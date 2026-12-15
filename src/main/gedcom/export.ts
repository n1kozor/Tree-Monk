import { writeFileSync, copyFileSync, mkdirSync, existsSync } from 'fs'
import { dirname, extname, join } from 'path'
import { Aliases, Attributes, Citations, Documents, EventParticipants, Events, Families, Godparents, Notes, Occupations, People, Places, Repositories, Sources, Witnesses } from '../db/repo'
import { resolveMediaPath } from '../db/connection'
import type { Alias, DocumentRecord, EventRecord, Occupation, Person } from '@shared/types'
import { givenWithPatronymic } from '@shared/personName'

function line(level: number, tag: string, value?: string | null): string {
  return value ? `${level} ${tag} ${value}` : `${level} ${tag}`
}

/** A filesystem-safe, title-based base name (no extension). */
function sanitizeName(title: string): string {
  return (
    (title || 'media')
      .replace(/[\\/:*?"<>|\n\r\t]+/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80) || 'media'
  )
}

/** The lower-case extension (no dot) of a path or URL, defaulting to `jpg`. */
function extOf(pathOrUrl: string): string {
  const clean = pathOrUrl.split('?')[0].split('#')[0]
  return (extname(clean) || '.jpg').replace('.', '').toLowerCase() || 'jpg'
}

interface MediaRef {
  /** GEDCOM `FILE` value: a relative `media/…` path, or the original http(s) URL. */
  file: string
  form: string
  title: string
}

/**
 * Copies each person's documents next to the .ged into a `media/` folder, named by
 * their TITLE (deduped), and returns docId → GEDCOM media reference. Remote (http)
 * media is referenced by URL as-is; missing local files are skipped.
 */
function collectMedia(
  people: Person[],
  gedDir: string,
  docsByPerson: Map<string, DocumentRecord[]>
): Map<string, MediaRef> {
  const refs = new Map<string, MediaRef>()
  const usedNames = new Set<string>()
  const mediaDir = join(gedDir, 'media')

  for (const p of people) {
    const docs = Documents.listForPerson(p.id)
    if (docs.length) docsByPerson.set(p.id, docs)
    for (const d of docs) {
      if (refs.has(d.id)) continue
      if (/^https?:\/\//i.test(d.filePath)) {
        refs.set(d.id, { file: d.filePath, form: extOf(d.filePath), title: d.title })
        continue
      }
      const filePath = resolveMediaPath(d.filePath)
      if (!existsSync(filePath)) continue
      const ext = extOf(filePath)
      const base = sanitizeName(d.title)
      let name = `${base}.${ext}`
      for (let i = 2; usedNames.has(name.toLowerCase()); i++) name = `${base}_${i}.${ext}`
      usedNames.add(name.toLowerCase())
      if (!existsSync(mediaDir)) mkdirSync(mediaDir, { recursive: true })
      try {
        copyFileSync(filePath, join(mediaDir, name))
        refs.set(d.id, { file: `media/${name}`, form: ext, title: d.title })
      } catch {
        /* unreadable source file — skip this one, keep exporting the rest */
      }
    }
  }
  return refs
}

/** GEDCOM date period for an occupation interval: `FROM x TO y` / `FROM x` / `TO y`. */
function periodValue(o: Occupation): string | null {
  if (o.startDate && o.endDate) return `FROM ${o.startDate} TO ${o.endDate}`
  if (o.startDate) return `FROM ${o.startDate}`
  if (o.endDate) return `TO ${o.endDate}`
  return null
}

/** Same period form for a life event's date + optional end date. */
function eventPeriod(e: EventRecord): string | null {
  if (e.date && e.endDate) return `FROM ${e.date} TO ${e.endDate}`
  if (e.date) return e.date
  if (e.endDate) return `TO ${e.endDate}`
  return null
}

/** Single-line NOTE payload (GEDCOM lines must not contain raw newlines). */
function flatNote(text: string | null | undefined): string | null {
  const s = (text ?? '').replace(/\s*\n\s*/g, ' ').trim()
  return s || null
}

/**
 * Multi-line NOTE structure: newlines become CONT lines, and any logical line
 * longer than the 5.5.1 limit is CONC-split. Split points avoid space edges —
 * readers trim line values, so a space at a CONC boundary would be lost.
 */
function pushNote(out: string[], level: number, text: string): void {
  const MAX = 200
  const chunk = (s: string): string[] => {
    const parts: string[] = []
    while (s.length > MAX) {
      let cut = MAX
      while (cut > 1 && (s[cut - 1] === ' ' || s[cut] === ' ')) cut--
      parts.push(s.slice(0, cut))
      s = s.slice(cut)
    }
    parts.push(s)
    return parts
  }
  const logical = text.replace(/\r\n?/g, '\n').split('\n')
  logical.forEach((l, i) => {
    const pieces = chunk(l)
    out.push(line(i === 0 ? level : level + 1, i === 0 ? 'NOTE' : 'CONT', pieces[0] || undefined))
    for (const p of pieces.slice(1)) out.push(line(level + 1, 'CONC', p))
  })
}

function nameValue(p: Person): string {
  // The patronymic rides in the given-name part, so every other program shows
  // "Иван Петрович /Иванов/" correctly; _PATR below lets TreeMonk split it back.
  return `${givenWithPatronymic(p.givenName, p.patronymic)} /${p.surname}/`.trim()
}

/**
 * GEDCOM cross-reference ids must be unique across the WHOLE file. A stored
 * gedcomId is reused verbatim (stable round-trips), but only its FIRST holder
 * keeps it; duplicates and records without one get the next free generated id.
 * The previous `@I${index}@` fallback could collide with an imported id on a
 * different person — importers (Gramps, MyHeritage) then merge the two records,
 * scrambling the whole tree (people fused, parent couples multiplied).
 */
function assignXrefs<T extends { id: string; gedcomId: string | null }>(
  items: T[],
  prefix: string,
  used: Set<string>
): Map<string, string> {
  const valid = /^@[^@\s]{1,20}@$/
  const out = new Map<string, string>()
  for (const it of items) {
    const gid = it.gedcomId
    if (gid && valid.test(gid) && !used.has(gid)) {
      out.set(it.id, gid)
      used.add(gid)
    }
  }
  let n = 1
  for (const it of items) {
    if (out.has(it.id)) continue
    let cand = `@${prefix}${n}@`
    while (used.has(cand)) cand = `@${prefix}${++n}@`
    out.set(it.id, cand)
    used.add(cand)
    n++
  }
  return out
}

export interface GedcomExportOptions {
  /** Drop confidential (isPrivate) people entirely — links to them vanish too. */
  excludePrivate?: boolean
  /** Living people stay in the structure but export as "Living //" with no facts. */
  anonymizeLiving?: boolean
}

export interface GedcomExportResult {
  /** The GEDCOM text that was written. */
  text: string
  /** Local files copied into the sibling `media/` folder next to the .ged —
   *  the caller tells the user about that folder (it is easy to leave behind). */
  mediaCount: number
}

/**
 * Exports the database (or a subset of people) to a GEDCOM 5.5.1 string.
 * Writes it to `filePath` and returns the string plus the media-file count.
 */
export function exportGedcom(
  filePath: string,
  personIds?: string[],
  opts: GedcomExportOptions = {}
): GedcomExportResult {
  const allPeople = People.list()
  const include = personIds && personIds.length ? new Set(personIds) : null
  let people = include ? allPeople.filter((p) => include.has(p.id)) : allPeople
  if (opts.excludePrivate) people = people.filter((p) => !p.isPrivate)
  const personSet = new Set(people.map((p) => p.id))
  // Living-person protection: the person keeps their place
  // in the structure (FAMS/FAMC), but every identifying fact is withheld.
  const isAnon = (p: Person): boolean => !!opts.anonymizeLiving && !p.deceased
  const byId = new Map(people.map((p) => [p.id, p]))
  const famHasLiving = (h: string | null, w: string | null): boolean =>
    [h, w].some((id) => {
      const sp = id ? byId.get(id) : undefined
      return !!sp && isAnon(sp)
    })

  // Assign stable, collision-free xrefs. One shared `used` set: the xref
  // namespace is global in a GEDCOM file, so a family id must never equal a
  // person id either.
  const usedXrefs = new Set<string>()
  const xref = assignXrefs(people, 'I', usedXrefs)

  const families = Families.list().filter((f) => {
    if (!include) return true
    return (
      (f.husbandId && personSet.has(f.husbandId)) ||
      (f.wifeId && personSet.has(f.wifeId)) ||
      f.childIds.some((c) => personSet.has(c))
    )
  })
  const famXref = assignXrefs(families, 'F', usedXrefs)

  // Sources + repositories go out as REAL records. This was the reported
  // 23/55-construct hole: the importer stored every source, citation, QUAY and
  // repository correctly, and the writer silently dropped all of it — a tree
  // could not be backed up or migrated via GEDCOM without losing its sourcing.
  // ALL sources are exported (even ones nothing cites, and on a scoped export
  // too): a source is research work in its own right, never derived data.
  const sources = Sources.list()
  const srcXref = assignXrefs(sources, 'S', usedXrefs)
  const repositories = Repositories.list()
  const repoXref = assignXrefs(repositories, 'R', usedXrefs)
  let subXref = '@SUB1@'
  for (let n = 1; usedXrefs.has(subXref); n++) subXref = `@SUB${n}@`
  usedXrefs.add(subXref)

  /** Single tag whose text may span lines (TITL/TEXT/ADDR…): newline → CONT. */
  const pushTagText = (level: number, tag: string, text: string): void => {
    const lines = text.replace(/\r\n?/g, '\n').split('\n')
    out.push(line(level, tag, lines[0] || undefined))
    for (const l of lines.slice(1)) out.push(line(level + 1, 'CONT', l || undefined))
  }

  /** One citation, exactly the shape the import reads back: SOUR pointer +
   *  PAGE + QUAY + NOTE. A source-less citation still writes its PAGE/NOTE. */
  const pushCitation = (
    c: { sourceId: string | null; page: string | null; quality: string | null; note: string | null },
    level: number
  ): void => {
    const sx = c.sourceId ? srcXref.get(c.sourceId) : undefined
    out.push(line(level, 'SOUR', sx))
    if (c.page) out.push(line(level + 1, 'PAGE', c.page))
    if (c.quality) out.push(line(level + 1, 'QUAY', c.quality))
    if (c.note) pushNote(out, level + 1, c.note)
  }

  /** An owner's citations bucketed by event tag ('' = record-level). Buckets are
   *  DELETED as they are written, so whatever an exporter section didn't claim
   *  falls through to the record level instead of being lost. */
  const citationBuckets = (
    ownerType: 'person' | 'family',
    ownerId: string
  ): Map<string, { sourceId: string | null; page: string | null; quality: string | null; note: string | null }[]> => {
    const m = new Map<string, { sourceId: string | null; page: string | null; quality: string | null; note: string | null }[]>()
    for (const c of Citations.forOwner(ownerType, ownerId)) {
      const key = (c.eventTag ?? '').toUpperCase()
      const arr = m.get(key) ?? []
      arr.push({ sourceId: c.sourceId, page: c.page, quality: c.quality, note: c.note })
      m.set(key, arr)
    }
    return m
  }
  const takeCites = (
    m: Map<string, { sourceId: string | null; page: string | null; quality: string | null; note: string | null }[]>,
    level: number,
    ...tags: string[]
  ): void => {
    for (const tag of tags) {
      for (const c of m.get(tag) ?? []) pushCitation(c, level)
      m.delete(tag)
    }
  }

  // Shared-event participants as a custom sub-structure (readers ignore the
  // underscore tag; our import restores person + role).
  const pushParticipants = (eventId: string, level: number): void => {
    for (const pt of EventParticipants.forEvent(eventId)) {
      if (!personSet.has(pt.personId)) continue
      out.push(line(level, '_PART', xref.get(pt.personId)))
      if (pt.role) out.push(line(level + 1, 'ROLE', pt.role))
    }
  }

  // Places: every PLAC gets the standard inline MAP coordinates, plus a
  // pointer to a shared `_LOC` place record (German GEDCOM-L extension) that
  // carries the coordinates and the GOV id (gov.genealogy.net) — so GEDCOM-L
  // readers re-import their place registry losslessly. Spellings mapped to the
  // same canonical place converge on ONE _LOC record, like the source programs
  // do. Readers that don't know _LOC skip it (underscore tag) and still get MAP.
  const placeRows = new Map(Places.list().map((r) => [r.name, r]))
  const fmtLati = (v: number): string => `${v < 0 ? 'S' : 'N'}${Math.abs(v).toFixed(6)}`
  const fmtLong = (v: number): string => `${v < 0 ? 'W' : 'E'}${Math.abs(v).toFixed(6)}`
  const locXref = new Map<string, string>()
  const locRecs: { x: string; name: string; lat: number; lon: number; govId: string | null }[] = []
  const pushPlace = (level: number, name: string): void => {
    out.push(line(level, 'PLAC', name))
    const row = placeRows.get(name.trim())
    if (!row) return
    const eff = (row.canonical && placeRows.get(row.canonical)) || row
    if (Number.isFinite(row.lat) && Number.isFinite(row.lon)) {
      out.push(line(level + 1, 'MAP'))
      out.push(line(level + 2, 'LATI', fmtLati(row.lat)))
      out.push(line(level + 2, 'LONG', fmtLong(row.lon)))
    }
    const govId = eff.gov_id ?? row.gov_id ?? null
    let x = locXref.get(eff.name)
    if (!x) {
      x = `@L${locXref.size + 1}@`
      locXref.set(eff.name, x)
      locRecs.push({ x, name: eff.name, lat: eff.lat, lon: eff.lon, govId })
    } else if (govId) {
      // A later spelling may carry the GOV id the record was created without.
      const rec = locRecs.find((r) => r.x === x)
      if (rec && !rec.govId) rec.govId = govId
    }
    out.push(line(level + 1, '_LOC', x))
  }

  // Reverse lookups: person -> families they belong to. Spouse families are
  // sorted (marriage order, then date) so multiple marriages export in
  // sequence — FAMS order is how GEDCOM readers infer it.
  const famsSortKey = (f: { marriageOrder: number | null; marriageDate: string | null }): string =>
    `${String(f.marriageOrder ?? 9999).padStart(4, '0')}|${f.marriageDate ?? '9999'}`
  const spouseFams = new Map<string, typeof families>()
  const childIn = new Map<string, string[]>()
  // (childId|famXref) -> per-parent relations. Equal sides export as the
  // standard FAMC/PEDI; differing sides as FTM-style _FREL/_MREL under CHIL.
  const childRelation = new Map<string, { father: string | null; mother: string | null }>()
  for (const f of families) {
    const fx = famXref.get(f.id)!
    for (const sid of [f.husbandId, f.wifeId]) {
      if (sid && personSet.has(sid)) {
        const arr = spouseFams.get(sid) ?? []
        arr.push(f)
        spouseFams.set(sid, arr)
      }
    }
    for (const cid of f.childIds) {
      if (personSet.has(cid)) {
        const arr = childIn.get(cid) ?? []
        arr.push(fx)
        childIn.set(cid, arr)
        const rel = f.childRelations?.[cid]
        if (rel && (rel.father || rel.mother)) childRelation.set(`${cid}|${fx}`, rel)
      }
    }
  }
  const spouseIn = new Map<string, string[]>()
  for (const [pid, fams] of spouseFams) {
    spouseIn.set(
      pid,
      [...fams].sort((a, b) => famsSortKey(a).localeCompare(famsSortKey(b))).map((f) => famXref.get(f.id)!)
    )
  }

  // Occupations grouped by person (the source of truth — may be several each).
  const occByPerson = new Map<string, Occupation[]>()
  for (const o of Occupations.all()) {
    const arr = occByPerson.get(o.personId) ?? []
    arr.push(o)
    occByPerson.set(o.personId, arr)
  }
  // Name variations grouped by person → exported as extra NAME records.
  const aliasByPerson = new Map<string, Alias[]>()
  for (const a of Aliases.all()) {
    const arr = aliasByPerson.get(a.personId) ?? []
    arr.push(a)
    aliasByPerson.set(a.personId, arr)
  }

  // Multimedia: copy each person's documents into a sibling `media/` folder (named
  // by their title) and reference them as OBJE records, so the export carries images.
  const docsByPerson = new Map<string, DocumentRecord[]>()
  const mediaRefs = collectMedia(people, dirname(filePath), docsByPerson)

  const out: string[] = []
  out.push(line(0, 'HEAD'))
  out.push(line(1, 'SOUR', 'TreeMonk'))
  out.push(line(2, 'NAME', 'TreeMonk Genealogy'))
  out.push(line(1, 'GEDC'))
  out.push(line(2, 'VERS', '5.5.1'))
  out.push(line(2, 'FORM', 'LINEAGE-LINKED'))
  out.push(line(1, 'CHAR', 'UTF-8'))
  // 5.5.1 requires a submitter; validators flag a file without one.
  out.push(line(1, 'SUBM', subXref))

  for (const p of people) {
    out.push(line(0, `${xref.get(p.id)} INDI`))
    if (isAnon(p)) {
      // Structure only: name withheld, sex + family links kept, RESN marks why.
      out.push(line(1, 'NAME', 'Living //'))
      if (p.sex !== 'U') out.push(line(1, 'SEX', p.sex))
      out.push(line(1, 'RESN', 'privacy'))
      for (const fx of spouseIn.get(p.id) ?? []) out.push(line(1, 'FAMS', fx))
      for (const fx of childIn.get(p.id) ?? []) out.push(line(1, 'FAMC', fx))
      continue
    }
    // Everything this person's research cites, bucketed by fact tag. Buckets
    // are consumed by the sections below; the remainder lands at INDI level so
    // a citation can never fall between two chairs.
    const cites = citationBuckets('person', p.id)
    // A placeholder spouse may have NO name at all. 5.5.1 makes NAME optional —
    // writing a bare "//" instead used to make some readers drop the person,
    // leaving their family a partner short.
    const nm = nameValue(p)
    if (nm !== '//') out.push(line(1, 'NAME', nm))
    // Name pieces: prefix/suffix as the standard NPFX/NSFX, the Rufname as the
    // _RUFNAME custom tag Gramps & the German genealogy programs use, and the
    // patronymic as our _PATR custom tag (GEDCOM has no standard one).
    if (nm !== '//') {
      if (p.namePrefix) out.push(line(2, 'NPFX', p.namePrefix))
      if (p.nameSuffix) out.push(line(2, 'NSFX', p.nameSuffix))
      if (p.callName) out.push(line(2, '_RUFNAME', p.callName))
      if (p.patronymic?.trim()) out.push(line(2, '_PATR', p.patronymic.trim()))
      // A source that proves a SPELLING cites the name itself (GEDCOM allows it).
      takeCites(cites, 2, 'NAME')
    }
    // Name variations as additional NAME records.
    for (const a of aliasByPerson.get(p.id) ?? []) {
      out.push(line(1, 'NAME', `${a.givenName} /${a.surname}/`.trim()))
      if (a.kind) out.push(line(2, 'TYPE', a.kind))
    }
    if (p.sex !== 'U') out.push(line(1, 'SEX', p.sex))
    // Vital events, each with its per-fact research note when present.
    const birthNote = flatNote(p.birthNote)
    if (p.birthDate || p.birthPlace || birthNote || cites.has('BIRT')) {
      out.push(line(1, 'BIRT'))
      if (p.birthDate) out.push(line(2, 'DATE', p.birthDate))
      if (p.birthPlace) pushPlace(2, p.birthPlace)
      if (birthNote) out.push(line(2, 'NOTE', birthNote))
      takeCites(cites, 2, 'BIRT')
    }
    const chrNote = flatNote(p.christeningNote)
    if (p.christeningDate || p.christeningPlace || chrNote || cites.has('CHR') || cites.has('BAPM')) {
      out.push(line(1, 'CHR'))
      if (p.christeningDate) out.push(line(2, 'DATE', p.christeningDate))
      if (p.christeningPlace) pushPlace(2, p.christeningPlace)
      if (chrNote) out.push(line(2, 'NOTE', chrNote))
      takeCites(cites, 2, 'CHR', 'BAPM')
    }
    const deathNote = flatNote(p.deathNote)
    if (p.deceased || p.deathDate || p.deathPlace || deathNote || cites.has('DEAT')) {
      if (p.deathDate || p.deathPlace) {
        out.push(line(1, 'DEAT'))
        if (p.deathDate) out.push(line(2, 'DATE', p.deathDate))
        if (p.deathPlace) pushPlace(2, p.deathPlace)
      } else {
        // Deceased, date unknown → `1 DEAT Y` asserts the event occurred (5.5.1).
        out.push(line(1, 'DEAT', 'Y'))
      }
      if (deathNote) out.push(line(2, 'NOTE', deathNote))
      takeCites(cites, 2, 'DEAT')
    }
    const burialNote = flatNote(p.burialNote)
    if (p.burialDate || p.burialPlace || burialNote || cites.has('BURI')) {
      out.push(line(1, 'BURI'))
      if (p.burialDate) out.push(line(2, 'DATE', p.burialDate))
      if (p.burialPlace) pushPlace(2, p.burialPlace)
      if (burialNote) out.push(line(2, 'NOTE', burialNote))
      takeCites(cites, 2, 'BURI')
    }
    if (p.illegitimate) out.push(line(1, '_ILLEGITIMATE', 'Y'))
    if (p.stillborn) out.push(line(1, '_STILLBORN', 'Y'))
    // Confidential person → the standard 5.5.1 restriction notice.
    if (p.isPrivate) out.push(line(1, 'RESN', 'confidential'))
    if (p.religion) out.push(line(1, 'RELI', p.religion))
    // Life events: residence as the standard RESI, everything else as a typed
    // EVEN — the import side turns both back into structured events.
    for (const ev of Events.forPerson(p.id)) {
      const period = eventPeriod(ev)
      const note = flatNote(ev.note)
      if (ev.type.toLowerCase() === 'residence') {
        out.push(line(1, 'RESI'))
        if (period) out.push(line(2, 'DATE', period))
        if (ev.place) pushPlace(2, ev.place)
        if (ev.value) out.push(line(2, 'NOTE', flatNote(ev.value)!))
        else if (note) out.push(line(2, 'NOTE', note))
        // Tag-matched citations ride on the FIRST such node (the bucket
        // empties, so later nodes don't repeat them).
        takeCites(cites, 2, 'RESI')
      } else {
        out.push(line(1, 'EVEN', ev.value ? flatNote(ev.value) ?? undefined : undefined))
        out.push(line(2, 'TYPE', ev.type))
        if (period) out.push(line(2, 'DATE', period))
        if (ev.place) pushPlace(2, ev.place)
        if (note) out.push(line(2, 'NOTE', note))
        takeCites(cites, 2, 'EVEN', 'CONF')
      }
      pushParticipants(ev.id, 2)
    }
    for (const occ of occByPerson.get(p.id) ?? []) {
      if (!occ.title) continue
      out.push(line(1, 'OCCU', occ.title))
      const period = periodValue(occ)
      if (period) out.push(line(2, 'DATE', period))
      takeCites(cites, 2, 'OCCU')
    }
    // Free-form attributes as the generic 5.5.1 attribute: FACT <value> / TYPE <key>.
    for (const attr of Attributes.forPerson(p.id)) {
      out.push(line(1, 'FACT', attr.value ? flatNote(attr.value) ?? undefined : undefined))
      out.push(line(2, 'TYPE', attr.key))
    }
    // Person notes: the visible profile field, then any linked note records
    // (GEDCOM-imported) whose text it doesn't already contain — without the
    // dedup a round-trip would double every note the import merged in.
    if (p.notes) pushNote(out, 1, p.notes)
    for (const n of Notes.forOwner('person', p.id)) {
      const t = n.text.trim()
      if (t && !(p.notes ?? '').includes(t)) pushNote(out, 1, t)
    }
    // Multimedia objects (FILE → media/<title>.<ext>, or the original URL).
    for (const d of docsByPerson.get(p.id) ?? []) {
      const m = mediaRefs.get(d.id)
      if (!m) continue
      out.push(line(1, 'OBJE'))
      out.push(line(2, 'FILE', m.file))
      out.push(line(3, 'FORM', m.form))
      if (m.title) out.push(line(2, 'TITL', m.title))
      // The profile photo carries the Ancestry/FamilySearch "preferred" flag,
      // which our import (and theirs) turns back into the portrait — without it
      // a round trip kept the pictures but lost which one was the face.
      if (d.id === p.profilePhotoId) out.push(line(2, '_PRIM', 'Y'))
    }
    // Godparents as the standard association structure (ASSO + RELA), which
    // Gramps & co. read back as an association — and our import restores it.
    for (const gid of Godparents.forPerson(p.id)) {
      if (!personSet.has(gid)) continue
      out.push(line(1, 'ASSO', xref.get(gid)))
      out.push(line(2, 'RELA', 'godparent'))
    }
    // Christening witnesses use the same ASSO structure with a witness RELA.
    for (const wid of Witnesses.forOwner('person', p.id)) {
      if (!personSet.has(wid)) continue
      out.push(line(1, 'ASSO', xref.get(wid)))
      out.push(line(2, 'RELA', 'christening witness'))
    }
    // Whatever is still in the buckets (record-level '' and any tag with no
    // exported node — e.g. a CENS citation on a person with no census event)
    // goes out at INDI level: less precise, never lost.
    for (const [, arr] of cites) for (const c of arr) pushCitation(c, 1)
    cites.clear()
    for (const fx of spouseIn.get(p.id) ?? []) out.push(line(1, 'FAMS', fx))
    for (const fx of childIn.get(p.id) ?? []) {
      out.push(line(1, 'FAMC', fx))
      // Non-birth pedigree (adopted/foster; "step" is our readable extension).
      // Only when BOTH parents agree — differing sides go out as _FREL/_MREL.
      const rel = childRelation.get(`${p.id}|${fx}`)
      if (rel && rel.father === rel.mother && rel.father) out.push(line(2, 'PEDI', rel.father))
    }
  }

  for (const f of families) {
    out.push(line(0, `${famXref.get(f.id)} FAM`))
    if (f.husbandId && personSet.has(f.husbandId))
      out.push(line(1, 'HUSB', xref.get(f.husbandId)))
    if (f.wifeId && personSet.has(f.wifeId)) out.push(line(1, 'WIFE', xref.get(f.wifeId)))
    for (const cid of f.childIds) {
      if (!personSet.has(cid)) continue
      out.push(line(1, 'CHIL', xref.get(cid)))
      // Per-parent relations that DIFFER (FTM convention; birth side omitted).
      // Withheld for an anonymized (living) child — adoption/foster/step is a
      // sensitive fact the anonymize-living option is meant to hide.
      const child = byId.get(cid)
      const rel = child && !isAnon(child) ? f.childRelations?.[cid] : undefined
      if (rel && rel.father !== rel.mother) {
        if (rel.father) out.push(line(2, '_FREL', rel.father))
        if (rel.mother) out.push(line(2, '_MREL', rel.mother))
      }
    }
    // A union with a living, anonymized spouse withholds its facts too — the
    // couple + children structure stays, dates/places/witnesses/events don't.
    const anonFam = famHasLiving(f.husbandId, f.wifeId)
    const fcites = anonFam
      ? new Map<string, { sourceId: string | null; page: string | null; quality: string | null; note: string | null }[]>()
      : citationBuckets('family', f.id)
    if (!anonFam && (f.marriageDate || f.marriagePlace || fcites.has('MARR'))) {
      out.push(line(1, 'MARR'))
      if (f.marriageDate) out.push(line(2, 'DATE', f.marriageDate))
      if (f.marriagePlace) pushPlace(2, f.marriagePlace)
      takeCites(fcites, 2, 'MARR')
    }
    // Notes written about the COUPLE itself. Withheld for an anonymized union,
    // like every other fact of it.
    if (!anonFam && f.notes) pushNote(out, 1, f.notes)
    // Non-marriage unions (partner / never-a-couple / other) as a custom tag —
    // readers ignore it, our import restores it.
    if (!anonFam && f.relationship) out.push(line(1, '_REL', f.relationship))
    // Marriage witnesses as a custom family-level pointer (our import restores
    // it; other readers safely ignore the underscore tag).
    for (const wid of anonFam ? [] : Witnesses.forOwner('family', f.id)) {
      if (personSet.has(wid)) out.push(line(1, '_WITN', xref.get(wid)))
    }
    // Family (union) events: the standard tags where one exists (DIV/ENGA/MARB),
    // everything else as a typed EVEN — the import side restores both.
    for (const ev of anonFam ? [] : Events.forOwner('family', f.id)) {
      const period = eventPeriod(ev)
      const note = flatNote(ev.note)
      const value = ev.value ? flatNote(ev.value) : null
      const tl = ev.type.toLowerCase()
      const std = tl === 'divorce' ? 'DIV' : tl === 'engagement' ? 'ENGA' : tl === 'banns' ? 'MARB' : null
      if (std) out.push(line(1, std))
      else {
        out.push(line(1, 'EVEN', value ?? undefined))
        out.push(line(2, 'TYPE', ev.type))
      }
      if (period) out.push(line(2, 'DATE', period))
      if (ev.place) pushPlace(2, ev.place)
      // A standard tag carries no payload — its text value travels as a NOTE.
      if (std && value) out.push(line(2, 'NOTE', value))
      if (note) out.push(line(2, 'NOTE', note))
      takeCites(fcites, 2, std ?? 'EVEN')
      pushParticipants(ev.id, 2)
    }
    // Family-linked note records (GEDCOM-imported) — withheld for a union with
    // an anonymized living spouse, like every other fact of that family.
    if (!anonFam) {
      for (const n of Notes.forOwner('family', f.id)) {
        if (n.text.trim()) pushNote(out, 1, n.text.trim())
      }
    }
    // Record-level and unmatched family citations — FAM level, never lost.
    for (const [, arr] of fcites) for (const c of arr) pushCitation(c, 1)
    fcites.clear()
  }

  // ---- Records: submitter, sources, repositories --------------------------
  out.push(line(0, `${subXref} SUBM`))
  out.push(line(1, 'NAME', 'TreeMonk'))
  for (const src of sources) {
    out.push(line(0, `${srcXref.get(src.id)} SOUR`))
    if (src.title) pushTagText(1, 'TITL', src.title)
    if (src.author) pushTagText(1, 'AUTH', src.author)
    if (src.publication) pushTagText(1, 'PUBL', src.publication)
    if (src.text) pushTagText(1, 'TEXT', src.text)
    if (src.recordDate) {
      out.push(line(1, 'DATA'))
      out.push(line(2, 'DATE', src.recordDate))
    }
    if (src.repositoryId && repoXref.has(src.repositoryId)) {
      out.push(line(1, 'REPO', repoXref.get(src.repositoryId)))
    }
  }
  for (const rep of repositories) {
    out.push(line(0, `${repoXref.get(rep.id)} REPO`))
    if (rep.name) pushTagText(1, 'NAME', rep.name)
    if (rep.address) pushTagText(1, 'ADDR', rep.address)
  }

  // Shared place records referenced by the _LOC pointers above (coordinates +
  // GOV id) — one per canonical place, GEDCOM-L style.
  for (const rec of locRecs) {
    out.push(line(0, `${rec.x} _LOC`))
    out.push(line(1, 'NAME', rec.name))
    if (Number.isFinite(rec.lat) && Number.isFinite(rec.lon)) {
      out.push(line(1, 'MAP'))
      out.push(line(2, 'LATI', fmtLati(rec.lat)))
      out.push(line(2, 'LONG', fmtLong(rec.lon)))
    }
    if (rec.govId) out.push(line(1, '_GOV', rec.govId))
  }

  out.push(line(0, 'TRLR'))
  const text = out.join('\n') + '\n'
  writeFileSync(filePath, text, 'utf-8')
  let mediaCount = 0
  for (const m of mediaRefs.values()) if (m.file.startsWith('media/')) mediaCount++
  return { text, mediaCount }
}
