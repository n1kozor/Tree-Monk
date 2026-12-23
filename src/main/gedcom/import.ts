import { copyFileSync, existsSync, readFileSync } from 'fs'
import { basename, dirname, extname, join } from 'path'
import { isFamilySearchId } from '@shared/familysearch'
import { mimeTypeOf } from '@shared/fileTypes'
import { mediaDocId } from '../mediaId'
import { getDb, mediaDir } from '../db/connection'
import { removeNamelessStubs } from '../db/admin'
import { Aliases, Attributes, Citations, Documents, EventParticipants, Events, Families, Godparents, Notes, Occupations, People, Places, Repositories, Sources, Witnesses } from '../db/repo'
import {
  child,
  childValue,
  collectPlaces,
  eventDetails,
  parseGedcom,
  type GedNode
} from './parser'
import type { Family, GedcomImportResult, Person, Sex } from '@shared/types'
import type { GedcomEncoding } from '@shared/gedcomEncodings'
import { decodeGedcom } from './encoding'
import { splitPatronymic } from '@shared/personName'

function parseName(value: string | null): { given: string; surname: string } {
  if (!value) return { given: '', surname: '' }
  const m = value.match(/^(.*?)\/(.*?)\/(.*)$/)
  if (m) return { given: (m[1] + m[3]).trim(), surname: m[2].trim() }
  return { given: value.trim(), surname: '' }
}

function mapSex(value: string | null): Sex {
  if (value === 'M' || value === 'F') return value
  return 'U'
}

/** Splits a GEDCOM occupation DATE into start/end (`FROM x TO y`, `FROM x`, `TO y`, or a single date). */
function parseOccupationPeriod(raw: string | null): { startDate: string | null; endDate: string | null } {
  const s = (raw ?? '').trim()
  if (!s) return { startDate: null, endDate: null }
  const both = /^FROM\s+(.+?)\s+TO\s+(.+)$/i.exec(s)
  if (both) return { startDate: both[1].trim(), endDate: both[2].trim() }
  const from = /^FROM\s+(.+)$/i.exec(s)
  if (from) return { startDate: from[1].trim(), endDate: null }
  const to = /^TO\s+(.+)$/i.exec(s)
  if (to) return { startDate: null, endDate: to[1].trim() }
  return { startDate: s, endDate: null }
}

// Every tag citations attach under. ENGA was missing while DIV was present —
// an engagement's citation silently vanished (reported); CONF/EMIG likewise.
const EVENT_TAGS = ['BIRT', 'DEAT', 'CHR', 'BURI', 'MARR', 'RESI', 'OCCU', 'EVEN', 'CENS', 'DIV', 'ENGA', 'MARB', 'CONF', 'EMIG', 'BAPM', 'NATU', 'IMMI']

/** First generic `EVEN` whose `TYPE` matches `re` (e.g. baptism), with its date/place. */
function eventByType(node: GedNode, re: RegExp): { date: string | null; place: string | null } | null {
  for (const ev of node.children) {
    if (ev.tag !== 'EVEN') continue
    if (re.test(childValue(ev, 'TYPE') ?? '')) return { date: childValue(ev, 'DATE'), place: childValue(ev, 'PLAC') }
  }
  return null
}

// EVEN TYPEs already captured as a structured field (christening) — not re-imported as a note.
// An EVEN whose TYPE *is* the christening — captured into the christening
// field, so not re-imported as a separate life event. EXACT match (anchored):
// a custom event like "Christening reception" / "Keresztelési évforduló" is a
// real event and must be kept, not swallowed.
const HANDLED_EVENT_TYPE = /^\s*(bapt(?:ism|ismus)?|christening|taufe|keresztel[eé]s|keresztel[őo])\s*$/i

/** Normalize a GEDCOM NAME/TYPE (or _AKA/NICK tag) to our canonical name-variant
 *  kinds — married / birth / aka / nickname / religious — so the alias chips
 *  translate. Unrecognised free-text TYPEs are kept verbatim. */
function normalizeAliasKind(raw: string | null, tag: string): string | null {
  const s = (raw ?? '').trim()
  if (!s) return tag === 'NICK' ? 'nickname' : tag === '_AKA' ? 'aka' : null
  if (/maiden|birth|geburt|szület|leány/i.test(s)) return 'birth'
  if (/married|ehe|házas/i.test(s)) return 'married'
  if (/^aka$|also\s*known/i.test(s)) return 'aka'
  if (/nick|bece|spitz/i.test(s)) return 'nickname'
  if (/relig|immigrant|szerzetes|orden/i.test(s)) return s.match(/relig|szerzetes|orden/i) ? 'religious' : s
  return s
}

/** RELA values that mean "witness" — checked BEFORE godparents, because e.g.
 *  "keresztelési tanú" (christening witness) also contains "kereszt". */
const WITNESS_RELA = /witness|tan[uú]|zeug/i
/** RELA values that mean "godparent" across the languages we meet. */
const GODPARENT_RELA = /god\s*(parent|father|mother)|kereszt|taufpat|pate|patin/i

/** The inline (non-pointer) NOTE directly under an event node, e.g. `2 NOTE …` inside `1 BIRT`. */
function eventNote(indi: GedNode, tag: string): string | null {
  const ev = child(indi, tag)
  if (!ev) return null
  for (const c of ev.children) {
    if (c.tag === 'NOTE' && !/^@.+@$/.test(c.value) && c.value.trim()) return c.value.trim()
  }
  return null
}


/** Collects the media references of a record's `OBJE > FILE` children — both
 *  http(s) URLs and LOCAL absolute paths (MyHeritage & co. GEDCOMs point
 *  at a folder on disk; `file://` URLs are normalized to plain paths).
 *  `primary` marks the GEDCOM "preferred"/portrait image (`_PRIM Y`,
 *  the Ancestry/FamilySearch extension), so it can become the profile photo. */
function mediaUrls(
  node: GedNode,
  objeByXref?: Map<string, GedNode>,
  baseDir?: string | null
): { url: string; title: string | null; primary: boolean; remote: boolean }[] {
  const out: { url: string; title: string | null; primary: boolean; remote: boolean }[] = []
  for (let obje of node.children) {
    if (obje.tag !== 'OBJE') continue
    // `1 OBJE @O01@` points at a top-level multimedia RECORD — resolve it and
    // read the same FILE/TITL structure from there (it used to be dropped).
    if (/^@.+@$/.test(obje.value)) {
      const rec = objeByXref?.get(obje.value)
      if (!rec) continue
      obje = rec
    }
    const primary = /^y/i.test(childValue(obje, '_PRIM') ?? childValue(obje, '_PRIMARY') ?? '')
    const title = childValue(obje, 'TITL')
    const files = obje.children.filter((c) => c.tag === 'FILE')
    const raws = files.length ? files.map((f) => f.value) : obje.value && !/^@.+@$/.test(obje.value) ? [obje.value] : []
    for (const raw of raws) {
      const url = raw.trim()
      if (!url) continue
      if (/^https?:\/\//i.test(url)) {
        out.push({ url, title, primary, remote: true })
        continue
      }
      // file:///C:/x.jpg → C:/x.jpg; file://server/share stays a UNC-ish path.
      const p = url.replace(/^file:\/\/\/?/i, '')
      // Absolute Windows (C:\ or C:/), UNC (\\server) or POSIX (/home/…) path.
      if (/^([A-Za-z]:[\\/]|\\\\|\/)/.test(p)) {
        out.push({ url: p, title, primary, remote: false })
        continue
      }
      // RELATIVE path ("media/kep.jpg") — the convention our own export and
      // most desktop programs use. Only resolvable when the .ged's folder is
      // known (file import, not pasted text), and only when the file exists.
      if (baseDir) {
        const abs = join(baseDir, p)
        if (existsSync(abs)) out.push({ url: abs, title, primary, remote: false })
      }
    }
  }
  return out
}

/** Imports a GEDCOM file into the database. Returns counts. The file is read as
 *  BYTES and decoded by its real character set (ANSEL, a Windows/DOS code page,
 *  UTF-16 …) — auto-detected unless the user picked one; reading every file as
 *  UTF-8 used to mangle the accented letters of legacy exports. */
export function importGedcomFile(filePath: string, encoding?: GedcomEncoding | null): GedcomImportResult {
  const decoded = decodeGedcom(readFileSync(filePath), encoding)
  // The file's own folder resolves relative media paths ("media/kep.jpg").
  return { ...importGedcomText(decoded.text, dirname(filePath)), encoding: decoded.encoding }
}

/**
 * The families of a file, those of one person in the order the person lists them: where
 * no date says which marriage came first, the order they are stored in does.
 */
function familiesInOrder(roots: readonly GedNode[]): GedNode[] {
  const families = roots.filter((r) => r.tag === 'FAM' && r.xref)
  const byXref = new Map<string, GedNode>()
  for (const fam of families) if (!byXref.has(fam.xref!)) byXref.set(fam.xref!, fam)
  /** Which ones somebody lists right before a family. */
  const before = new Map<string, string[]>()
  for (const indi of roots) {
    if (indi.tag !== 'INDI') continue
    const own = indi.children.filter((c) => c.tag === 'FAMS' && byXref.has(c.value)).map((c) => c.value)
    for (let i = 1; i < own.length; i++) before.set(own[i], [...(before.get(own[i]) ?? []), own[i - 1]])
  }
  const placed = new Set<GedNode>()
  for (const fam of families) {
    const waiting = [fam]
    while (waiting.length) {
      const next = waiting[waiting.length - 1]
      const first = (before.get(next.xref!) ?? [])
        .map((x) => byXref.get(x)!)
        // Two people can contradict each other; then the file's own order decides.
        .find((f) => !placed.has(f) && !waiting.includes(f))
      if (first) waiting.push(first)
      else placed.add(waiting.pop()!)
    }
  }
  return [...placed]
}

/** Imports GEDCOM content, extracting people, families, sources, notes & citations. */
export function importGedcomText(text: string, mediaBaseDir: string | null = null): GedcomImportResult {
  const roots = parseGedcom(text)
  const result = {
    people: 0,
    families: 0,
    skipped: 0,
    sources: 0,
    notes: 0,
    citations: 0,
    documents: 0,
    peopleCreated: 0,
    peopleUpdated: 0,
    familiesCreated: 0,
    familiesUpdated: 0
  }

  const run = getDb().transaction(() => {
    // --- Places: inline MAP coordinates + shared _LOC records (GEDCOM-L) ---
    // A GEDCOM-L place registry arrives as `0 @L1@ _LOC` records; their
    // coordinates and GOV ids land in the gazetteer, and a spelling that
    // references a _LOC gets its canonical mapping for free.
    for (const p of collectPlaces(roots)) {
      if (p.lat !== null && p.lon !== null) Places.upsert(p.name, p.lat, p.lon)
      if (p.govId || p.canonical) Places.adoptGedcomMeta(p.name, p)
    }

    // --- Repositories (REPO) ---
    for (const r of roots.filter((n) => n.tag === 'REPO' && n.xref)) {
      Repositories.upsert({
        gedcomId: r.xref,
        name: childValue(r, 'NAME') ?? '',
        address: childValue(r, 'ADDR')
      })
    }

    // --- Notes (@N@ NOTE records) ---
    const noteByXref = new Map<string, string>()
    const noteTextByXref = new Map<string, string>()
    for (const n of roots.filter((x) => x.tag === 'NOTE' && x.xref)) {
      const existing = Notes.findByGedcomId(n.xref!)
      const note = existing
        ? (Notes.create(n.value, n.xref, existing.id), existing)
        : Notes.create(n.value, n.xref)
      noteByXref.set(n.xref!, note.id)
      noteTextByXref.set(n.xref!, n.value)
      result.notes++
    }

    // --- Sources (@S@ SOUR records) ---
    const sourceByXref = new Map<string, string>()
    for (const s of roots.filter((x) => x.tag === 'SOUR' && x.xref)) {
      const repoPtr = childValue(s, 'REPO')
      const repo = repoPtr ? Repositories.findByGedcomId(repoPtr) : null
      // A source's own date (1 DATA / 2 DATE, or a direct 1 DATE) → chronological sort.
      const dataNode = s.children.find((c) => c.tag === 'DATA')
      const recordDate = (dataNode ? childValue(dataNode, 'DATE') : null) ?? childValue(s, 'DATE') ?? null
      // A NOTE on the source (inline or a @N@ pointer) has no column of its
      // own — it is appended to the source TEXT rather than dropped.
      const srcNotes: string[] = []
      for (const c of s.children) {
        if (c.tag !== 'NOTE') continue
        const txt = /^@.+@$/.test(c.value) ? noteTextByXref.get(c.value) ?? '' : c.value
        if (txt.trim()) srcNotes.push(txt.trim())
      }
      const srcText = [childValue(s, 'TEXT'), ...srcNotes].filter(Boolean).join('\n\n') || null
      const src = Sources.upsert({
        gedcomId: s.xref,
        title: childValue(s, 'TITL') ?? '',
        author: childValue(s, 'AUTH'),
        publication: childValue(s, 'PUBL'),
        repositoryId: repo?.id ?? null,
        text: srcText,
        recordDate
      })
      sourceByXref.set(s.xref!, src.id)
      result.sources++
    }

    const processNotes = (node: GedNode, ownerType: string, ownerId: string): void => {
      for (const c of node.children) {
        if (c.tag !== 'NOTE') continue
        const ptr = /^@.+@$/.test(c.value) ? c.value : null
        if (ptr) {
          const nid = noteByXref.get(ptr)
          if (nid) Notes.link(nid, ownerType, ownerId)
        } else if (c.value.trim()) {
          const note = Notes.create(c.value)
          Notes.link(note.id, ownerType, ownerId)
          result.notes++
        }
      }
    }

    // Existing citation keys per owner, so a re-import never piles up duplicates.
    const citeSeen = new Map<string, Set<string>>()
    const citeKeyset = (ownerType: 'person' | 'family', ownerId: string): Set<string> => {
      const mapKey = `${ownerType}:${ownerId}`
      let set = citeSeen.get(mapKey)
      if (!set) {
        set = new Set(
          Citations.forOwner(ownerType, ownerId).map((c) => `${c.sourceId ?? ''}|${c.eventTag ?? ''}|${c.page ?? ''}`)
        )
        citeSeen.set(mapKey, set)
      }
      return set
    }

    const addCitation = (
      sourNode: GedNode,
      ownerType: 'person' | 'family',
      ownerId: string,
      eventTag: string | null
    ): void => {
      const ptr = /^@.+@$/.test(sourNode.value) ? sourNode.value : null
      const sourceId = ptr ? sourceByXref.get(ptr) ?? null : null
      const page = childValue(sourNode, 'PAGE')
      const key = `${sourceId ?? ''}|${eventTag ?? ''}|${page ?? ''}`
      const seen = citeKeyset(ownerType, ownerId)
      if (seen.has(key)) return // identical citation already present — skip
      seen.add(key)
      const data = child(sourNode, 'DATA')
      // Ancestry stores the citation's web link as DATA.WWW — losing it strips
      // hundreds of record links from a typical Ancestry tree.
      const www = data ? childValue(data, 'WWW') : null
      const baseNote = data ? childValue(data, 'TEXT') : childValue(sourNode, 'NOTE')
      Citations.create({
        sourceId,
        ownerType,
        ownerId,
        eventTag,
        page,
        quality: childValue(sourNode, 'QUAY'),
        note: [baseNote, www].filter(Boolean).join('\n') || null
      })
      result.citations++
    }

    const processCitations = (node: GedNode, ownerType: 'person' | 'family', ownerId: string): void => {
      for (const c of node.children) if (c.tag === 'SOUR') addCitation(c, ownerType, ownerId, null)
      for (const ev of node.children) {
        if (!EVENT_TAGS.includes(ev.tag)) continue
        for (const c of ev.children) if (c.tag === 'SOUR') addCitation(c, ownerType, ownerId, ev.tag)
      }
      // A citation on a NAME records which document proves a SPELLING — GEDCOM
      // allows it, and it used to be dropped. Kept under the 'NAME' tag, which
      // is exactly where the export writes it back.
      if (ownerType === 'person') {
        for (const nm of node.children) {
          if (nm.tag !== 'NAME') continue
          for (const c of nm.children) if (c.tag === 'SOUR') addCitation(c, ownerType, ownerId, 'NAME')
        }
      }
    }

    // Multimedia (OBJE → FILE URL) → link-documents attached to the given people.
    // Deduped by URL across the targets so a re-import never piles up copies.
    // Top-level multimedia records, for `1 OBJE @O01@` pointer references.
    const objeByXref = new Map<string, GedNode>()
    for (const o of roots) if (o.tag === 'OBJE' && o.xref) objeByXref.set(o.xref, o)

    const importMedia = (node: GedNode, personIds: string[]): void => {
      const targets = personIds.filter(Boolean)
      if (!targets.length) return
      let primaryPortrait: string | null = null // `_PRIM Y` flagged image
      let firstUntitled: string | null = null // first untitled image = the portrait
      for (const { url, title, primary, remote } of mediaUrls(node, objeByXref, mediaBaseDir)) {
        const docId = mediaDocId(url)
        const isImg = /\.(jpe?g|png|gif|webp|bmp|tiff?)(\?|$)/i.test(url)
        // Deterministic id makes this idempotent: an existing doc (possibly
        // already downloaded → local path) is reused, never re-created, and just
        // (re-)linked to the people referencing it. `attach` is INSERT OR IGNORE.
        const existing = Documents.get(docId)
        if (existing) {
          for (const pid of targets) Documents.attach(docId, pid)
        } else if (remote) {
          Documents.create(
            {
              title: title ?? (isImg ? 'GEDCOM kép' : 'GEDCOM hivatkozás'),
              kind: isImg ? 'photo' : 'other',
              filePath: url,
              mimeType: 'text/uri-list',
              personIds: targets
            },
            docId
          )
          result.documents++
        } else {
          // LOCAL file reference: copy it into media storage so the tree stays
          // self-contained even if the referenced folder later moves. If the
          // copy fails (locked / cloud placeholder error), reference the file
          // in place — it still renders while the original path is valid.
          if (!existsSync(url)) continue // dead path — skip silently
          const ext = extname(url).toLowerCase()
          let storedPath = url
          try {
            const dest = join(mediaDir(), `${docId}${ext}`)
            if (!existsSync(dest)) copyFileSync(url, dest)
            storedPath = dest
          } catch {
            /* keep the original path */
          }
          Documents.create(
            {
              title: title?.trim() || basename(url, extname(url)),
              kind: isImg ? 'photo' : 'other',
              filePath: storedPath,
              mimeType: mimeTypeOf(url),
              personIds: targets
            },
            docId
          )
          result.documents++
        }
        // Portrait detection. There is rarely a `_PRIM` flag, so we treat the
        // first UNTITLED image as the profile photo: in FamilySearch GEDCOMs a
        // titled OBJE is a document scan (e.g. "A. Henrik halálozás"), while the
        // person's portrait carries no title.
        if (isImg) {
          if (primary) primaryPortrait = docId
          else if (!firstUntitled && !title?.trim()) firstUntitled = docId
        }
      }
      // Set the profile photo for a single person (INDI media), but never override
      // an avatar that's already set — keeps re-imports idempotent and respects a
      // user's manual choice. It renders once the background download localizes it.
      const portrait = primaryPortrait ?? firstUntitled
      if (portrait && targets.length === 1) {
        const p = People.get(targets[0])
        if (p && !p.profilePhotoId) People.update(targets[0], { profilePhotoId: portrait })
      }
    }

    // Life events. `RESI` and typed `EVEN`s become STRUCTURED events (the same
    // "Events" list the app edits, and what our export writes) instead of the
    // note-dump they used to be — so residence/military/etc. survive a
    // round-trip. Baptism EVENs already became the christening field. Deduped
    // so a re-import never duplicates.
    const importEvents = (indi: GedNode, personId: string): void => {
      let existing: Map<string, string> | null = null
      const keyOf = (e: { type: string; date: string | null; endDate: string | null; place: string | null; value: string | null }): string =>
        `${e.type}|${e.date ?? ''}|${e.endDate ?? ''}|${e.place ?? ''}|${e.value ?? ''}`
      // Returns the event id (created or already-present) so participants can attach.
      const addEvent = (input: {
        type: string
        date: string | null
        endDate: string | null
        place: string | null
        value: string | null
        note: string | null
      }): string | null => {
        if (!input.date && !input.endDate && !input.place && !input.value && !input.note) return null
        if (!existing) existing = new Map(Events.forPerson(personId).map((e) => [keyOf(e), e.id]))
        const key = keyOf(input)
        const have = existing.get(key)
        if (have) return have
        const created = Events.create('person', personId, input)
        existing.set(key, created.id)
        return created.id
      }
      const inlineNote = (ev: GedNode): string | null => {
        for (const c of ev.children) {
          if (c.tag === 'NOTE' && !/^@.+@$/.test(c.value) && c.value.trim()) return c.value.trim()
        }
        return null
      }
      for (const ev of indi.children) {
        if (ev.tag === 'CONF') {
          // Confirmation was simply not on the imported-event list, so the
          // whole event (and with it every BEF-qualified date the probe put
          // there) vanished. It round-trips as a typed EVEN.
          const { startDate, endDate } = parseOccupationPeriod(childValue(ev, 'DATE'))
          const eid = addEvent({
            type: 'confirmation',
            date: startDate,
            endDate,
            place: childValue(ev, 'PLAC'),
            value: null,
            note: inlineNote(ev)
          })
          if (eid) pendingParticipants.push({ eventId: eid, node: ev })
        } else if (ev.tag === 'RESI') {
          const { startDate, endDate } = parseOccupationPeriod(childValue(ev, 'DATE'))
          const eid = addEvent({
            type: 'residence',
            date: startDate,
            endDate,
            place: childValue(ev, 'PLAC'),
            value: null,
            note: inlineNote(ev)
          })
          if (eid) pendingParticipants.push({ eventId: eid, node: ev })
        } else if (ev.tag === 'EVEN') {
          const rawType = (childValue(ev, 'TYPE') ?? '').trim()
          if (HANDLED_EVENT_TYPE.test(rawType)) continue
          const { startDate, endDate } = parseOccupationPeriod(childValue(ev, 'DATE'))
          const eid = addEvent({
            type: rawType || 'other',
            date: startDate,
            endDate,
            place: childValue(ev, 'PLAC'),
            value: ev.value.trim() || null,
            note: inlineNote(ev)
          })
          if (eid) pendingParticipants.push({ eventId: eid, node: ev })
        }
      }
    }

    // --- Individuals ---
    const indis = roots.filter((r) => r.tag === 'INDI' && r.xref)
    const personByXref = new Map<string, string>()
    // Shared-event participants (`_PART @X@` + ROLE under an event node) are
    // attached AFTER everyone exists; collected while events import.
    const pendingParticipants: { eventId: string; node: GedNode }[] = []
    const famIdByXref = new Map<string, string>()
    for (const indi of indis) {
      const xref = indi.xref!
      const nameNode = child(indi, 'NAME')
      const parsed = parseName(nameNode?.value ?? null)
      const surname = parsed.surname
      // Patronymic (our _PATR tag): stored apart, and peeled off the end of the
      // given-name part where our export (and most programs) also put it.
      const patronymic = nameNode ? childValue(nameNode, '_PATR')?.trim() || null : null
      const given = splitPatronymic(parsed.given, patronymic)
      const birth = eventDetails(indi, 'BIRT')
      const death = eventDetails(indi, 'DEAT')
      const burial = eventDetails(indi, 'BURI')
      // A `DEAT` event marks the person dead even with no DATE (e.g. `1 DEAT Y`).
      // A burial likewise implies death. And someone born long enough ago that they
      // cannot plausibly be alive is presumed deceased — Ancestry exports often omit
      // any death/burial for clearly-historical people, which would otherwise flood
      // the data-issue checker with false "probably deceased" flags. Threshold kept in
      // sync with sanity.ts MAX_LIVING_AGE (110).
      const hasDeath = !!child(indi, 'DEAT')
      const hasBurial = !!child(indi, 'BURI')
      const birthYearM = /(\d{4})/.exec(birth.date ?? '')
      const presumedDead = birthYearM !== null && new Date().getFullYear() - Number(birthYearM[1]) > 110
      // Some exporters (FamilySearch) record the christening as a generic
      // `EVEN` with `TYPE Baptism/Christening` instead of a `CHR`/`BAPM` tag.
      const evenChristening = eventByType(indi, HANDLED_EVENT_TYPE)
      // Person-level NOTEs (inline text or @N@ pointers) land in the visible
      // profile notes field — that is where Heredis/PAF & co. show
      // them, so an import must not park them in an invisible side table only.
      const noteParts: string[] = []
      for (const c of indi.children) {
        if (c.tag !== 'NOTE') continue
        const text = /^@.+@$/.test(c.value) ? noteTextByXref.get(c.value) ?? '' : c.value
        const t = text.trim()
        if (t && !noteParts.includes(t)) noteParts.push(t)
      }
      const input = {
        gedcomId: xref,
        // FamilySearch person id, so the default-root can be resolved post-import.
        // ONLY `_FSFTID` is a real FamilySearch tree id (and only when it matches
        // the FS format). A GEDCOM `RIN` is a foreign record id other tools emit
        // (e.g. MyHeritage "MH:I512"); storing it as fsId wrongly enabled
        // FamilySearch sync/open on non-FS people, which fails.
        fsId: isFamilySearchId(childValue(indi, '_FSFTID'))
          ? childValue(indi, '_FSFTID')
          : null,
        givenName: given,
        patronymic,
        surname,
        sex: mapSex(childValue(indi, 'SEX')),
        birthDate: birth.date,
        birthPlace: birth.place,
        deathDate: death.date,
        deathPlace: death.place,
        deceased: hasDeath || hasBurial || presumedDead,
        burialDate: burial.date,
        burialPlace: burial.place,
        // Christening: CHR → BAPM → generic EVEN/TYPE Baptism. religion (RELI).
        christeningDate:
          eventDetails(indi, 'CHR').date ?? eventDetails(indi, 'BAPM').date ?? evenChristening?.date ?? null,
        christeningPlace:
          eventDetails(indi, 'CHR').place ?? eventDetails(indi, 'BAPM').place ?? evenChristening?.place ?? null,
        religion: childValue(indi, 'RELI'),
        // Per-fact research notes (`2 NOTE` under the vital event) round-trip
        // into the same field our export writes them from.
        birthNote: eventNote(indi, 'BIRT'),
        deathNote: eventNote(indi, 'DEAT'),
        christeningNote: eventNote(indi, 'CHR') ?? eventNote(indi, 'BAPM'),
        burialNote: eventNote(indi, 'BURI'),
        illegitimate: /^y/i.test(childValue(indi, '_ILLEGITIMATE') ?? '') || undefined,
        stillborn: /^y/i.test(childValue(indi, '_STILLBORN') ?? '') || undefined,
        // 5.5.1 restriction notice → confidential flag. ONLY the "confidential"
        // value sets it — NOT "privacy", which our own protected export writes
        // as the ANONYMIZE-LIVING marker (RESN privacy). Conflating them would
        // make every living person permanently confidential after a round-trip.
        isPrivate: /confidential/i.test(childValue(indi, 'RESN') ?? '') || undefined,
        // Name pieces (NPFX/NSFX + the German-convention _RUFNAME) live under NAME.
        namePrefix: nameNode ? childValue(nameNode, 'NPFX') : null,
        nameSuffix: nameNode ? childValue(nameNode, 'NSFX') : null,
        callName: nameNode
          ? childValue(nameNode, '_RUFNAME') ?? childValue(nameNode, 'RUFNAME')
          : null,
        notes: noteParts.length ? noteParts.join('\n\n') : null
      }
      // Match a stable id FIRST (fs_id), then the file-local xref. Existing
      // people are merged NON-destructively (curated fields are never wiped).
      const matched = (input.fsId && People.findByFsId(input.fsId)) || People.findByGedcomId(xref)
      let person: Person
      if (matched) {
        People.fillFrom(matched.id, input)
        person = People.get(matched.id)!
        result.peopleUpdated++
      } else {
        person = People.create(input)
        result.peopleCreated++
      }
      personByXref.set(xref, person.id)
      // Occupations: add each `OCCU` (single date or FROM..TO period), skipping
      // any that already exist for this person so a re-import never duplicates.
      const haveOcc = new Set(
        Occupations.forPerson(person.id).map((o) => `${o.title}|${o.startDate ?? ''}|${o.endDate ?? ''}`)
      )
      for (const occ of indi.children.filter((c) => c.tag === 'OCCU')) {
        const title = occ.value.trim()
        if (!title) continue
        const { startDate, endDate } = parseOccupationPeriod(childValue(occ, 'DATE'))
        const key = `${title}|${startDate ?? ''}|${endDate ?? ''}`
        if (haveOcc.has(key)) continue
        haveOcc.add(key)
        Occupations.create(person.id, { title, startDate, endDate })
      }
      // Name variations → aliases. The FIRST NAME is the primary; extra NAME
      // records plus _AKA / NICK become aliases (deduped so re-import is safe).
      const haveAlias = new Set(
        Aliases.forPerson(person.id).map((a) => `${a.givenName}|${a.surname}`)
      )
      const nameNodes = indi.children.filter((c) => c.tag === 'NAME')
      const variantNodes = [
        ...nameNodes.slice(1),
        ...indi.children.filter((c) => c.tag === '_AKA' || c.tag === 'NICK'),
        // A NICK may also sit UNDER the name (2 NICK …) — 5.5.1 puts it there.
        ...(nameNode ? nameNode.children.filter((c) => c.tag === 'NICK') : [])
      ]
      for (const node of variantNodes) {
        const { given, surname: aliasSurname } = parseName(node.value)
        if (!given && !aliasSurname) continue
        const key = `${given}|${aliasSurname}`
        if (haveAlias.has(key)) continue
        haveAlias.add(key)
        Aliases.create(person.id, {
          givenName: given,
          surname: aliasSurname,
          kind: normalizeAliasKind(childValue(node, 'TYPE'), node.tag)
        })
      }
      // Free-form attributes (FACT <value> / TYPE <key>) — deduped on re-import.
      const haveAttr = new Set(Attributes.forPerson(person.id).map((a) => `${a.key}|${a.value ?? ''}`))
      for (const fact of indi.children.filter((c) => c.tag === 'FACT')) {
        const attrKey = (childValue(fact, 'TYPE') ?? '').trim()
        const attrValue = fact.value.trim() || null
        if (!attrKey && !attrValue) continue
        const dedup = `${attrKey || 'FACT'}|${attrValue ?? ''}`
        if (haveAttr.has(dedup)) continue
        haveAttr.add(dedup)
        Attributes.create(person.id, { key: attrKey || 'FACT', value: attrValue })
      }
      processNotes(indi, 'person', person.id)
      processCitations(indi, 'person', person.id)
      importMedia(indi, [person.id])
      importEvents(indi, person.id)
    }
    result.people = personByXref.size

    // --- Associations (ASSO @X@ / RELA …) --- second pass, so the association
    // target exists no matter where it sits in the file. Witness RELAs are
    // checked FIRST ("keresztelési tanú" also contains "kereszt"). Both adds
    // are INSERT OR IGNORE → re-imports never duplicate.
    for (const indi of indis) {
      const personId = personByXref.get(indi.xref!)
      if (!personId) continue
      for (const asso of indi.children) {
        if (asso.tag !== 'ASSO') continue
        const target = /^@.+@$/.test(asso.value) ? personByXref.get(asso.value) : null
        if (!target) continue
        const rela = childValue(asso, 'RELA') ?? ''
        if (WITNESS_RELA.test(rela)) Witnesses.add('person', personId, target)
        else if (GODPARENT_RELA.test(rela)) Godparents.add(personId, target)
      }
    }

    // --- Families ---
    const resolve = (x: string | null): string | null => (x ? personByXref.get(x) ?? null : null)
    /** The families this file has brought so far, new or known before. */
    const met = new Set<string>()
    for (const fam of familiesInOrder(roots)) {
      const xref = fam.xref!
      const marr = eventDetails(fam, 'MARR')
      const relRaw = (childValue(fam, '_REL') ?? '').toLowerCase()
      const relationship =
        relRaw === 'partner' || relRaw === 'none' || relRaw === 'other'
          ? (relRaw as 'partner' | 'none' | 'other')
          : /unmarried|partner|élettárs|lebensgef/i.test(relRaw)
            ? ('partner' as const)
            : null
      // FAM-level NOTEs (inline text or @N@ pointers) — exactly like a person's.
      // These were dropped on import, so anything written about the couple
      // itself ("married in the bride's parish, banns read 3×") vanished, even
      // though the families table has always had a place to keep it.
      const famNotes: string[] = []
      for (const c of fam.children) {
        if (c.tag !== 'NOTE') continue
        const text = /^@.+@$/.test(c.value) ? noteTextByXref.get(c.value) ?? '' : c.value
        const t = text.trim()
        if (t && !famNotes.includes(t)) famNotes.push(t)
      }
      const input = {
        gedcomId: xref,
        husbandId: resolve(childValue(fam, 'HUSB')),
        wifeId: resolve(childValue(fam, 'WIFE')),
        marriageDate: marr.date,
        marriagePlace: marr.place,
        relationship,
        notes: famNotes.length ? famNotes.join('\n\n') : null,
        childIds: fam.children
          .filter((c) => c.tag === 'CHIL')
          .map((c) => resolve(c.value))
          .filter((id): id is string => !!id)
      }
      // Match by xref first, then by parent pair, so re-imports merge instead
      // of duplicating. Existing families are filled NON-destructively and their
      // children are UNIONed (never dropped).
      const matched =
        Families.findByGedcomId(xref) ||
        (input.husbandId && input.wifeId
          ? Families.findByParents(input.husbandId, input.wifeId)
          : Families.findByOneParent(input.husbandId, input.wifeId, input.childIds, met))
      let family: Family
      if (matched) {
        const childIds = Array.from(new Set([...matched.childIds, ...input.childIds]))
        family = Families.update(matched.id, {
          gedcomId: matched.gedcomId ?? xref,
          husbandId: matched.husbandId ?? input.husbandId,
          wifeId: matched.wifeId ?? input.wifeId,
          marriageDate: matched.marriageDate ?? input.marriageDate,
          marriagePlace: matched.marriagePlace ?? input.marriagePlace,
          relationship: matched.relationship ?? input.relationship,
          childIds
        })
        result.familiesUpdated++
      } else {
        family = Families.create(input)
        result.familiesCreated++
      }
      // Marriage witnesses (our own `1 _WITN @X@` custom tag, plus plain WITN).
      for (const w of fam.children.filter((c) => c.tag === '_WITN' || c.tag === 'WITN')) {
        const wid = /^@.+@$/.test(w.value) ? personByXref.get(w.value) : null
        if (wid) Witnesses.add('family', family.id, wid)
      }
      famIdByXref.set(xref, family.id)
      met.add(family.id)
      // Per-parent child relations (FTM-style _FREL/_MREL under CHIL).
      const mapRel = (v: string | null): 'adopted' | 'foster' | 'step' | null => {
        const t = (v ?? '').toLowerCase()
        if (/adopt/.test(t)) return 'adopted'
        if (/foster|nevel/.test(t)) return 'foster'
        if (/step|mostoha/.test(t)) return 'step'
        return null
      }
      for (const chil of fam.children.filter((c) => c.tag === 'CHIL')) {
        const cid = resolve(chil.value)
        if (!cid) continue
        const frel = mapRel(childValue(chil, '_FREL'))
        const mrel = mapRel(childValue(chil, '_MREL'))
        if (frel) Families.setChildRelation(family.id, cid, 'father', frel)
        if (mrel) Families.setChildRelation(family.id, cid, 'mother', mrel)
      }
      // Family (union) events: standard DIV/ENGA/MARB plus typed EVEN become
      // structured family events — deduped so a re-import never duplicates.
      {
        const keyOf = (e: { type: string; date: string | null; place: string | null }): string =>
          `${e.type.toLowerCase()}|${e.date ?? ''}|${e.place ?? ''}`
        const haveEv = new Map(Events.forOwner('family', family.id).map((e) => [keyOf(e), e.id]))
        const famNote = (node: GedNode): string | null => {
          for (const c of node.children) {
            if (c.tag === 'NOTE' && !/^@.+@$/.test(c.value) && c.value.trim()) return c.value.trim()
          }
          return null
        }
        const addFamEvent = (type: string, node: GedNode, value: string | null): void => {
          const { startDate, endDate } = parseOccupationPeriod(childValue(node, 'DATE'))
          const input = {
            type,
            date: startDate,
            endDate,
            place: childValue(node, 'PLAC'),
            value,
            note: famNote(node)
          }
          if (!input.date && !input.endDate && !input.place && !input.value && !input.note) return
          const key = keyOf(input)
          const have = haveEv.get(key)
          if (have) {
            pendingParticipants.push({ eventId: have, node })
            return
          }
          const created = Events.create('family', family.id, input)
          haveEv.set(key, created.id)
          pendingParticipants.push({ eventId: created.id, node })
        }
        for (const c of fam.children) {
          if (c.tag === 'DIV') addFamEvent('divorce', c, null)
          else if (c.tag === 'ENGA') addFamEvent('engagement', c, null)
          else if (c.tag === 'MARB') addFamEvent('banns', c, null)
          else if (c.tag === 'EVEN') {
            const rawType = (childValue(c, 'TYPE') ?? '').trim()
            addFamEvent(rawType || 'other', c, c.value.trim() || null)
          }
        }
      }
      processNotes(fam, 'family', family.id)
      processCitations(fam, 'family', family.id)
      // Family-level media (e.g. a marriage record image) → attached to both spouses.
      importMedia(fam, [family.husbandId, family.wifeId].filter((x): x is string => !!x))
    }
    // --- Child pedigree (FAMC / PEDI: adopted, foster, step) ---
    for (const indi of indis) {
      const personId = personByXref.get(indi.xref!)
      if (!personId) continue
      for (const famc of indi.children.filter((c) => c.tag === 'FAMC')) {
        const famId = famIdByXref.get(famc.value)
        if (!famId) continue
        const pedi = (childValue(famc, 'PEDI') ?? '').toLowerCase()
        const rel = /adopt/.test(pedi)
          ? 'adopted'
          : /foster|nevel/.test(pedi)
            ? 'foster'
            : /step|mostoha/.test(pedi)
              ? 'step'
              : null
        if (rel) Families.setChildRelation(famId, personId, 'both', rel)
      }
    }

    // --- Shared-event participants (_PART + ROLE) — upsert, so re-imports are safe ---
    for (const { eventId, node } of pendingParticipants) {
      for (const part of node.children.filter((c) => c.tag === '_PART' || c.tag === 'PART')) {
        const pid = /^@.+@$/.test(part.value) ? personByXref.get(part.value) : null
        if (pid) EventParticipants.set(eventId, pid, childValue(part, 'ROLE'))
      }
    }

    result.people = result.peopleCreated + result.peopleUpdated
    result.families = result.familiesCreated + result.familiesUpdated
  })

  run()
  // Drop nameless married-in stubs (no name, no dates, no ancestry).
  removeNamelessStubs({ keepSpouses: true })
  return result
}
