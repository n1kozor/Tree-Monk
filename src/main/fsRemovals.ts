/**
 * FamilySearch deletions → local cleanup.
 *
 * A refresh from FamilySearch used to only ever ADD: a birth place, an event, a
 * source … removed on FamilySearch stayed in TreeMonk for good. Removing them
 * needs provenance — a value the user typed in locally must never be deleted
 * just because FamilySearch lacks it. So every import / sync remembers what
 * FamilySearch held for the person (`fs_snapshots`). An item counts as removed
 * on FamilySearch when it was in that snapshot, FamilySearch no longer has it,
 * and the local copy is still the very value FamilySearch had. Events carry
 * their own provenance (`fs_key` = the FamilySearch fact's content), so a
 * deleted or edited fact is found even for persons imported before snapshots.
 *
 * Conservative on purpose: a collection whose download failed (rate limit,
 * network) is treated as unknown — never as "everything was deleted".
 */
import { getDb } from './db/connection'
import { Aliases, Collaborations, Documents, Occupations, People, Places } from './db/repo'
import { mediaDocId } from './mediaId'
import { canonicalizeCountryInPlace } from '@shared/placeNormalize'
import type { FsNode } from './db/fsIngest'
import type { FsRemoval, Person } from '@shared/types'

type PersonNode = Extract<FsNode, { t: 'i' }>

const VITALS = [
  'birthDate',
  'birthPlace',
  'deathDate',
  'deathPlace',
  'christeningDate',
  'christeningPlace',
  'burialDate',
  'burialPlace',
  'religion',
  'birthNote',
  'deathNote',
  'christeningNote',
  'burialNote'
] as const
type Vital = (typeof VITALS)[number]
const PLACES = new Set<Vital>(['birthPlace', 'deathPlace', 'christeningPlace', 'burialPlace'])

/** What FamilySearch held for one person. */
interface FsState {
  f: Partial<Record<Vital, string>>
  alt: string[]
  oc: string[]
  ev: string[]
  no: string[]
  src: string[]
  media: string[]
}

/** The extra collections of a person (notes, memories, sources) as fetched just
 *  now; null = the download failed, so nothing can be concluded from it. */
export interface FsExtrasNow {
  notes: string[] | null
  media: { u: string }[] | null
  sources: FsNode[] | null
}

type Kind = FsRemoval['kind']

const uniq = (xs: string[]): string[] => [...new Set(xs)]
const nonEmpty = (v: string | null | undefined): string | null => (v && v.trim() ? v : null)

/** The importer's event key (`Events.importOnce` fs_key) for an FS fact. */
export function fsEventKey(e: { type?: string | null; date?: string | null; place?: string | null; value?: string | null }): string {
  const type = (e.type ?? 'other').trim() || 'other'
  return `${type}|${e.date ?? ''}|${e.place ?? ''}|${e.value ?? ''}`
}
const isBaptism = (type: string | null | undefined): boolean => /bapti|christen/i.test(type ?? '')
const aliasKey = (g: string | null | undefined, s: string | null | undefined): string =>
  `${(g ?? '').trim()}|${(s ?? '').trim()}`
const sourceKeys = (nodes: FsNode[]): string[] =>
  uniq(nodes.flatMap((n) => (n.t === 's' && n.sid ? [n.sid] : [])))
const mediaKeys = (media: { u: string }[]): string[] =>
  uniq(media.map((m) => (m.u ?? '').trim()).filter((u) => /^https?:\/\//i.test(u)).map(mediaDocId))
const noteKeys = (notes: string[]): string[] => uniq(notes.map((n) => (n ?? '').trim()).filter(Boolean))

/** FamilySearch's state of a person, from its record (+ extras when known). */
function stateOf(n: PersonNode, extras?: Partial<FsExtrasNow>): FsState {
  const f: FsState['f'] = {}
  const put = (k: Vital, v: string | null | undefined): void => {
    const x = nonEmpty(v)
    if (x) f[k] = x
  }
  put('birthDate', n.bd)
  put('birthPlace', n.bp)
  put('deathDate', n.dd)
  put('deathPlace', n.dp)
  put('christeningDate', n.cd)
  put('christeningPlace', n.cp)
  put('burialDate', n.bud)
  put('burialPlace', n.bup)
  put('religion', n.re)
  put('birthNote', n.bn)
  put('deathNote', n.dn)
  put('christeningNote', n.cn)
  put('burialNote', n.un)
  // A Baptism fact fills the christening FIELD when FamilySearch has no
  // christening of its own (applyFsEvents routes it there) — so that is the
  // field's FamilySearch value.
  if (!f.christeningDate && !f.christeningPlace) {
    const b = (n.ev ?? []).find((e) => isBaptism(e.type) && (e.date || e.place))
    if (b) {
      put('christeningDate', b.date)
      put('christeningPlace', b.place)
    }
  }
  return {
    f,
    alt: uniq((n.alt ?? []).map((a) => aliasKey(a.g, a.s)).filter((k) => k !== '|')),
    oc: uniq((n.oc ?? []).map((o) => (o.title ?? '').trim().toLowerCase()).filter(Boolean)),
    ev: uniq((n.ev ?? []).map(fsEventKey)),
    no: noteKeys(extras?.notes ?? n.no ?? []),
    src: sourceKeys(extras?.sources ?? []),
    media: mediaKeys(extras?.media ?? n.media ?? [])
  }
}

// ---- snapshot storage --------------------------------------------------------

function readSnapshot(personId: string, fsId: string | null): FsState | null {
  const row = getDb().prepare('SELECT fs_id, data FROM fs_snapshots WHERE person_id = ?').get(personId) as
    | { fs_id: string | null; data: string }
    | undefined
  // A snapshot of ANOTHER FamilySearch record (the person was re-linked) says
  // nothing about this one.
  if (!row || (row.fs_id ?? null) !== (fsId ?? null)) return null
  try {
    const d = JSON.parse(row.data) as Partial<FsState>
    return { f: d.f ?? {}, alt: d.alt ?? [], oc: d.oc ?? [], ev: d.ev ?? [], no: d.no ?? [], src: d.src ?? [], media: d.media ?? [] }
  } catch {
    return null
  }
}

function writeSnapshot(personId: string, fsId: string | null, s: FsState): void {
  getDb()
    .prepare(
      `INSERT INTO fs_snapshots (person_id, fs_id, data, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(person_id) DO UPDATE SET fs_id = excluded.fs_id, data = excluded.data, updated_at = excluded.updated_at`
    )
    .run(personId, fsId, JSON.stringify(s), new Date().toISOString())
}

/** Everything in `a` plus everything in `b` (b's vital values win). */
function union(a: FsState | null, b: FsState): FsState {
  if (!a) return b
  return {
    f: { ...a.f, ...b.f },
    alt: uniq([...a.alt, ...b.alt]),
    oc: uniq([...a.oc, ...b.oc]),
    ev: uniq([...a.ev, ...b.ev]),
    no: uniq([...a.no, ...b.no]),
    src: uniq([...a.src, ...b.src]),
    media: uniq([...a.media, ...b.media])
  }
}

const fsIdOf = (personId: string): string | null =>
  ((getDb().prepare('SELECT fs_id FROM people WHERE id = ?').get(personId) as { fs_id: string | null } | undefined)
    ?.fs_id ?? null)

/** Import (bulk or relatives): remember what FamilySearch holds for the person,
 *  ADDED to what was known before — an import never forgets an item. */
export function rememberFsPerson(personId: string, n: PersonNode): void {
  writeSnapshot(personId, n.fid, union(readSnapshot(personId, n.fid), stateOf(n)))
}

/** Import: a source FamilySearch cites for the person. */
export function rememberFsSource(personId: string, sid: string | null | undefined): void {
  if (!sid) return
  const fsId = fsIdOf(personId)
  if (!fsId) return
  const s = readSnapshot(personId, fsId) ?? union(null, { f: {}, alt: [], oc: [], ev: [], no: [], src: [], media: [] })
  if (s.src.includes(sid)) return
  writeSnapshot(personId, fsId, { ...s, src: [...s.src, sid] })
}

// ---- detection ------------------------------------------------------------------

/** Same place written differently ("Budapest, Hungary" vs. the standardized
 *  "Budapest, Magyarország") — same check as the field diff uses. */
function samePlace(a: string, b: string): boolean {
  if (a.trim() === b.trim()) return true
  if (canonicalizeCountryInPlace(a) === canonicalizeCountryInPlace(b)) return true
  const pa = Places.get(a)
  const pb = pa ? Places.get(b) : null
  return !!pa && !!pb && Math.abs(pa.lat - pb.lat) < 0.0015 && Math.abs(pa.lon - pb.lon) < 0.0015
}

function sameValue(field: Vital, local: string | null, fs: string): boolean {
  if (!local) return false
  return PLACES.has(field) ? samePlace(local, fs) : local.trim() === fs.trim()
}

interface EventRow {
  id: string
  type: string
  date: string | null
  place: string | null
  value: string | null
  fs_key: string
}
const fsEvents = (personId: string): EventRow[] =>
  getDb()
    .prepare(
      "SELECT id, type, date, place, value, fs_key FROM events WHERE owner_type = 'person' AND owner_id = ? AND coalesce(fs_key, '') != ''"
    )
    .all(personId) as EventRow[]

/** A FamilySearch event the user has not edited since the import. */
const untouched = (e: EventRow): boolean => fsEventKey(e) === e.fs_key

function citationsOf(personId: string, sid: string): { id: string; source_id: string; title: string }[] {
  return getDb()
    .prepare(
      `SELECT c.id, c.source_id, s.title FROM citations c JOIN sources s ON s.id = c.source_id
       WHERE c.owner_type = 'person' AND c.owner_id = ? AND s.gedcom_id = ?`
    )
    .all(personId, sid) as { id: string; source_id: string; title: string }[]
}

const encodeKey = (kind: Kind, entry: string): string => `${kind}:${entry}`
function decodeKey(key: string): { kind: Kind; entry: string } | null {
  const i = key.indexOf(':')
  if (i < 1) return null
  const kind = key.slice(0, i) as Kind
  return ['field', 'alias', 'occupation', 'event', 'note', 'source', 'media'].includes(kind)
    ? { kind, entry: key.slice(i + 1) }
    : null
}

const clip = (s: string, n = 160): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** Everything FamilySearch no longer has while the local person still carries
 *  it unchanged. `n` is the person's current FamilySearch record (fetched
 *  under the person's own id — not a merge redirect), `extras` the collections
 *  fetched with it. The first look at a person without a snapshot stores the
 *  current state as the baseline for later comparisons. */
export function detectFsRemovals(p: Person, n: PersonNode, extras: FsExtrasNow): FsRemoval[] {
  if (!p.fsId || n.fid !== p.fsId) return []
  const now = stateOf(n, {
    notes: extras.notes ?? [],
    media: extras.media ?? [],
    sources: extras.sources ?? []
  })
  let snap = readSnapshot(p.id, p.fsId)
  if (!snap) {
    // Baseline: only what was actually downloaded (an unknown collection stays
    // empty, so it can never produce a false removal later).
    writeSnapshot(p.id, p.fsId, {
      ...now,
      no: extras.notes ? now.no : [],
      media: extras.media ? now.media : [],
      src: extras.sources ? now.src : []
    })
    snap = null
  }
  const out: FsRemoval[] = []

  if (snap) {
    for (const field of VITALS) {
      const was = snap.f[field]
      if (!was || now.f[field]) continue
      const local = p[field] as string | null
      if (sameValue(field, local, was)) out.push({ key: encodeKey('field', field), kind: 'field', label: field, text: local! })
    }
    if (snap.alt.length) {
      const nowAlt = new Set(now.alt)
      const local = Aliases.forPerson(p.id)
      for (const k of snap.alt) {
        if (nowAlt.has(k)) continue
        const a = local.find((x) => aliasKey(x.givenName, x.surname) === k)
        if (a) out.push({ key: encodeKey('alias', k), kind: 'alias', label: null, text: `${a.givenName} ${a.surname}`.trim() })
      }
    }
    if (snap.oc.length) {
      const nowOc = new Set(now.oc)
      const local = Occupations.forPerson(p.id)
      for (const k of snap.oc) {
        if (nowOc.has(k)) continue
        const o = local.find((x) => x.title.trim().toLowerCase() === k)
        if (o) out.push({ key: encodeKey('occupation', k), kind: 'occupation', label: null, text: o.title })
      }
    }
    if (extras.notes && snap.no.length) {
      const nowNo = new Set(now.no)
      const localNotes = p.notes ?? ''
      for (const k of snap.no) {
        if (!nowNo.has(k) && localNotes.includes(k)) out.push({ key: encodeKey('note', k), kind: 'note', label: null, text: clip(k) })
      }
    }
    if (extras.sources && snap.src.length) {
      const nowSrc = new Set(now.src)
      for (const sid of snap.src) {
        if (nowSrc.has(sid)) continue
        const c = citationsOf(p.id, sid)[0]
        if (c) out.push({ key: encodeKey('source', sid), kind: 'source', label: null, text: c.title || sid })
      }
    }
    if (extras.media && snap.media.length) {
      const nowMedia = new Set(now.media)
      const attached = new Set(Documents.listForPerson(p.id).map((d) => d.id))
      for (const id of snap.media) {
        if (nowMedia.has(id) || !attached.has(id)) continue
        out.push({ key: encodeKey('media', id), kind: 'media', label: null, text: Documents.get(id)?.title || id })
      }
    }
  }

  // Events need no snapshot: an fs_key IS the proof the row came from
  // FamilySearch. Gone (deleted, or edited → new key) and untouched locally.
  const nowEv = new Set(now.ev)
  for (const e of fsEvents(p.id)) {
    if (nowEv.has(e.fs_key) || !untouched(e)) continue
    const text = [e.date, e.place, e.value].filter((x) => x && x.trim()).join(' · ')
    out.push({ key: encodeKey('event', e.fs_key), kind: 'event', label: e.type, text: text || e.type })
  }
  return out
}

// ---- apply --------------------------------------------------------------------

/**
 * After a one-person refresh: removes the ticked items (`remove`), keeps the
 * unticked ones (`keep`) as local data, and records FamilySearch's current
 * state so neither is offered again. Each item is re-checked first — something
 * FamilySearch has again, or the user changed meanwhile, is left alone.
 * Returns how many items were removed.
 */
export function applyFsRemovals(
  personId: string,
  n: PersonNode,
  extras: FsExtrasNow,
  sel: { remove?: string[]; keep?: string[] } = {}
): number {
  const db = getDb()
  const p = People.get(personId)
  if (!p || !p.fsId || p.fsId !== n.fid) return 0
  const now = stateOf(n, { notes: extras.notes ?? [], media: extras.media ?? [], sources: extras.sources ?? [] })
  const snap = readSnapshot(personId, p.fsId)
  // FamilySearch has it (again)? Collections whose download failed count as
  // "not seen" — the preview already confirmed those items were gone.
  const onFs = (kind: Kind, entry: string): boolean => {
    switch (kind) {
      case 'field':
        return !!now.f[entry as Vital]
      case 'alias':
        return now.alt.includes(entry)
      case 'occupation':
        return now.oc.includes(entry)
      case 'event':
        return now.ev.includes(entry)
      case 'note':
        return !!extras.notes && now.no.includes(entry)
      case 'source':
        return !!extras.sources && now.src.includes(entry)
      case 'media':
        return !!extras.media && now.media.includes(entry)
    }
  }

  let removed = 0
  const settled: { kind: Kind; entry: string }[] = []
  db.transaction(() => {
    for (const key of sel.remove ?? []) {
      const k = decodeKey(key)
      if (!k || onFs(k.kind, k.entry)) continue
      settled.push(k)
      const cur = People.get(personId)!
      switch (k.kind) {
        case 'field': {
          const field = k.entry as Vital
          if (!VITALS.includes(field)) break
          const was = snap?.f[field]
          if (was && sameValue(field, cur[field] as string | null, was)) {
            People.update(personId, { [field]: null })
            removed++
          }
          break
        }
        case 'alias': {
          const a = Aliases.forPerson(personId).find((x) => aliasKey(x.givenName, x.surname) === k.entry)
          if (a) {
            Aliases.remove(a.id)
            removed++
          }
          break
        }
        case 'occupation': {
          const o = Occupations.forPerson(personId).find((x) => x.title.trim().toLowerCase() === k.entry)
          if (o) {
            Occupations.remove(o.id)
            removed++
          }
          break
        }
        case 'event': {
          const e = fsEvents(personId).find((x) => x.fs_key === k.entry && untouched(x))
          if (e) {
            db.prepare('DELETE FROM events WHERE id = ?').run(e.id)
            removed++
          }
          break
        }
        case 'note': {
          const text = cur.notes ?? ''
          if (k.entry && text.includes(k.entry)) {
            const next = text.replace(k.entry, '').replace(/\n{3,}/g, '\n\n').trim()
            People.update(personId, { notes: next || null })
            removed++
          }
          break
        }
        case 'source': {
          const cs = citationsOf(personId, k.entry)
          for (const c of cs) db.prepare('DELETE FROM citations WHERE id = ?').run(c.id)
          if (cs.length) removed++
          break
        }
        case 'media': {
          // Only the link to the person goes — the file stays in the document
          // library (it may carry the user's own tags or notes).
          if (Documents.listForPerson(personId).some((d) => d.id === k.entry)) {
            Documents.detach(k.entry, personId)
            if (cur.profilePhotoId === k.entry) People.update(personId, { profilePhotoId: null, profilePhotoCrop: null })
            removed++
          }
          break
        }
      }
    }
    for (const key of sel.keep ?? []) {
      const k = decodeKey(key)
      if (!k || onFs(k.kind, k.entry)) continue
      settled.push(k)
      // A kept FamilySearch event becomes a plain local one, so it is not
      // offered for removal on every later refresh.
      if (k.kind === 'event') {
        db.prepare("UPDATE events SET fs_key = NULL WHERE owner_type = 'person' AND owner_id = ? AND fs_key = ?").run(
          personId,
          k.entry
        )
      }
    }

    // Snapshot := what was known + what FamilySearch has now − what is settled.
    const next = union(snap, {
      ...now,
      no: extras.notes ? now.no : [],
      media: extras.media ? now.media : [],
      src: extras.sources ? now.src : []
    })
    for (const s of settled) {
      if (s.kind === 'field') delete next.f[s.entry as Vital]
      else if (s.kind === 'alias') next.alt = next.alt.filter((x) => x !== s.entry)
      else if (s.kind === 'occupation') next.oc = next.oc.filter((x) => x !== s.entry)
      else if (s.kind === 'event') next.ev = next.ev.filter((x) => x !== s.entry)
      else if (s.kind === 'note') next.no = next.no.filter((x) => x !== s.entry)
      else if (s.kind === 'source') next.src = next.src.filter((x) => x !== s.entry)
      else if (s.kind === 'media') next.media = next.media.filter((x) => x !== s.entry)
    }
    writeSnapshot(personId, p.fsId, next)
  })()
  return removed
}

/** Collaboration discussions are a read-only mirror: once FamilySearch has
 *  none left (and the download worked), none are kept locally either. */
export function clearFsCollaborationsIfGone(personId: string, fetched: boolean, di: unknown[] | undefined): void {
  if (fetched && !di?.length) Collaborations.replaceForPerson(personId, [])
}
