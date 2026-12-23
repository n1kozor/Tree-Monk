import type Database from 'better-sqlite3'
import { getDb } from './connection'
import { OWNED, repairFamilies } from './familyRepair'
import { AppSettings, Aliases, columnsPointingTo, Families, insertRows, People } from './repo'
import { norm, sameNameForDup } from '@shared/nameMatch'
import { birthDateRelation } from './dupDate'
import type { DuplicateCandidate, MergeResolution, MergeResult, Person, SnapshotRow } from '@shared/types'
import { displayName, patronymicsDiffer } from '@shared/personName'

/**
 * Duplicate-person detection + merge. Detection blocks by surname prefix to stay
 * fast on big trees; merge repoints every relationship/attachment from the victim
 * onto the survivor inside one transaction and records a single reversible audit
 * entry (table_name '__merge__'), so the whole merge undoes from the History view.
 */

const yearNum = (d: string | null): number | null => {
  const m = d?.match(/\b(\d{4})\b/)
  return m ? Number(m[1]) : null
}
const name = (p: Person): string => displayName(p) || '—'
const pairKey = (a: string, b: string): string => [a, b].sort().join('|')

/**
 * Birth date for matching, falling back to the christening date when there is no
 * birth date — church records often hold ONLY a christening (≈ the birth time).
 * Without this, a person with just a christening looks "undated", so a 1876
 * christening would not be ruled out against a 1903 birth (a real false positive).
 */
const effBirth = (p: Person): string | null => p.birthDate || p.christeningDate

const SCORE_THRESHOLD = 45
const MAX_CANDIDATES = 300

// ---------------- Detection ----------------

export function scanDuplicates(): DuplicateCandidate[] {
  const db = getDb()
  const people = People.list()
  const families = Families.list()
  const dismissed = new Set(
    (db.prepare('SELECT key FROM dismissed_merges').all() as { key: string }[]).map((r) => r.key)
  )

  // Relationship lookups for the "shared parent / spouse" signals + exclusions.
  const parentsOf = new Map<string, Set<string>>()
  const spousesOf = new Map<string, Set<string>>()
  for (const f of families) {
    const par = [f.husbandId, f.wifeId].filter((x): x is string => !!x)
    for (const c of f.childIds) {
      const s = parentsOf.get(c) ?? new Set<string>()
      par.forEach((p) => s.add(p))
      parentsOf.set(c, s)
    }
    if (f.husbandId && f.wifeId) {
      for (const [a, b] of [[f.husbandId, f.wifeId], [f.wifeId, f.husbandId]] as const) {
        const s = spousesOf.get(a) ?? new Set<string>()
        s.add(b)
        spousesOf.set(a, s)
      }
    }
  }
  const directlyRelated = (a: string, b: string): boolean =>
    !!parentsOf.get(a)?.has(b) || !!parentsOf.get(b)?.has(a) || !!spousesOf.get(a)?.has(b)
  const shareParent = (a: string, b: string): boolean => {
    const pa = parentsOf.get(a)
    const pb = parentsOf.get(b)
    if (!pa || !pb) return false
    for (const x of pa) if (pb.has(x)) return true
    return false
  }

  const scorePair = (a: Person, b: Person): DuplicateCandidate | null => {
    if (a.id === b.id) return null
    if (a.sex !== 'U' && b.sex !== 'U' && a.sex !== b.sex) return null // different sex → not a dup
    if (directlyRelated(a.id, b.id)) return null // married / parent-child to each other → not a dup

    // Names must match strictly: the given name shares a canonical form (synonym
    // group / accent-folded), not a loose edit-distance neighbour — so "Margit"
    // and "Mária" are NOT the same person.
    if (!sameNameForDup(a.givenName, a.surname, b.givenName, b.surname)) return null
    // Two different recorded patronymics (Петрович ≠ Сергеевич) mean two
    // different fathers, so the pair is never a duplicate.
    if (patronymicsDiffer(a.patronymic, b.patronymic)) return null

    // A duplicate is decided by FOUR things only: the name, the birth date, a
    // shared parent and a shared spouse — nothing else (no birthplace, no GEDCOM/FS
    // id). Birth date is a hard gate: the same name with a DIFFERENT birth date
    // means different people (a stillborn child's name was commonly reused for a
    // later sibling), so it never counts as a duplicate. The christening date
    // stands in when there is no birth date (church records often have only that).
    const rel = birthDateRelation(effBirth(a), effBirth(b))
    if (rel === 'diff') return null

    const reasons: string[] = ['name']
    let score = 40

    if (rel === 'same') {
      score += 25
      reasons.push('birthYear')
    }
    if (shareParent(a.id, b.id)) {
      score += 20
      reasons.push('sharedParent')
    } else if (
      spousesOf.get(a.id) &&
      spousesOf.get(b.id) &&
      [...(spousesOf.get(a.id) as Set<string>)].some((x) => (spousesOf.get(b.id) as Set<string>).has(x))
    ) {
      score += 15
      reasons.push('sharedSpouse')
    }

    if (score < SCORE_THRESHOLD) return null
    return { aId: a.id, bId: b.id, score: Math.round(Math.min(score, 99)), reasons }
  }

  // Block by surname prefix so we never compare the whole tree pairwise.
  const blocks = new Map<string, Person[]>()
  for (const p of people) {
    const key = norm(p.surname).slice(0, 4) || '∅'
    const arr = blocks.get(key) ?? []
    arr.push(p)
    blocks.set(key, arr)
  }

  const out: DuplicateCandidate[] = []
  for (const group of blocks.values()) {
    // Sub-bucket very large blocks by birth decade to bound the pair count.
    const buckets: Person[][] =
      group.length > 800 ? bucketByDecade(group) : [group]
    for (const bucket of buckets) {
      for (let i = 0; i < bucket.length; i++) {
        for (let j = i + 1; j < bucket.length; j++) {
          const cand = scorePair(bucket[i], bucket[j])
          if (cand && !dismissed.has(pairKey(cand.aId, cand.bId))) out.push(cand)
        }
      }
    }
  }
  out.sort((x, y) => y.score - x.score)
  return out.slice(0, MAX_CANDIDATES)
}

function bucketByDecade(group: Person[]): Person[][] {
  const m = new Map<number, Person[]>()
  for (const p of group) {
    const y = yearNum(p.birthDate)
    const dec = y === null ? -1 : Math.floor(y / 10)
    const arr = m.get(dec) ?? []
    arr.push(p)
    m.set(dec, arr)
  }
  // Undated people could match anyone → keep them visible against every decade.
  const undated = m.get(-1) ?? []
  return [...m.entries()].filter(([d]) => d !== -1).map(([, arr]) => [...arr, ...undated])
}

export function dismissMerge(aId: string, bId: string): void {
  getDb().prepare('INSERT OR IGNORE INTO dismissed_merges (key) VALUES (?)').run(pairKey(aId, bId))
}

/** Every dismissed "not a duplicate" pair key (`idA|idB`, sorted). */
export function listDismissedMerges(): string[] {
  return (getDb().prepare('SELECT key FROM dismissed_merges').all() as { key: string }[]).map((r) => r.key)
}

/** Un-dismiss a pair — it shows up in the next duplicate scan again. */
export function restoreMerge(key: string): void {
  getDb().prepare('DELETE FROM dismissed_merges WHERE key = ?').run(key)
}

// ---------------- Merge ----------------

type Row = SnapshotRow['row']

const setAudit = (db: Database.Database, on: boolean): void => {
  db.prepare('UPDATE audit_state SET enabled = ? WHERE id = 1').run(on ? 1 : 0)
}

/** Every column that says whom a row is about: those the database knows of, and those
 *  that can hold the id of something else as well. */
const mentions = (db: Database.Database): { table: string; column: string; only?: string }[] => [
  ...columnsPointingTo(db, 'people'),
  ...OWNED.map((table) => ({ table, column: 'owner_id', only: "owner_type = 'person'" })),
  { table: 'board_nodes', column: 'ref_id' }
]

/** Every row about these people, and about these families of theirs. */
function rowsAbout(db: Database.Database, people: string[], families: string[]): SnapshotRow[] {
  const find = (table: string, column: string, ids: string[], only = '1'): SnapshotRow[] =>
    (db.prepare(`SELECT * FROM ${table} WHERE ${column} IN (${ids.map(() => '?').join()}) AND ${only}`).all(...ids) as Row[]).map(
      (row) => ({ table, row })
    )
  return [
    ...find('people', 'id', people),
    ...find('families', 'id', families),
    ...find('family_children', 'family_id', families),
    ...OWNED.flatMap((table) => find(table, 'owner_id', families, "owner_type = 'family'")),
    ...mentions(db).flatMap(({ table, column, only }) => find(table, column, people, only))
  ]
}

/** The columns that tell the rows of a table apart. */
function keysOf(db: Database.Database): (table: string) => string[] {
  const known = new Map<string, string[]>()
  return (table) => {
    const keys =
      known.get(table) ??
      (db.prepare(`PRAGMA table_info("${table}")`).all() as { name: string; pk: number }[])
        .filter((column) => column.pk)
        .map((column) => column.name)
    known.set(table, keys)
    return keys
  }
}

/** What leads from one state back to an earlier one. Whatever is added or changed
 *  elsewhere in the meantime stays as it is. */
interface WayBack {
  /** Was not there before (only what identifies it). */
  made: SnapshotRow[]
  /** Is not there any more. */
  gone: SnapshotRow[]
  /** Has changed (what identifies it, and the former values). */
  changed: SnapshotRow[]
}

function wayBack(db: Database.Database, before: SnapshotRow[], now: SnapshotRow[]): WayBack {
  const keys = keysOf(db)
  const only = (row: Row, columns: string[]): Row => Object.fromEntries(columns.map((c) => [c, row[c]]))
  const byKey = (rows: SnapshotRow[]): Map<string, SnapshotRow> =>
    new Map(rows.map((entry) => [JSON.stringify([entry.table, only(entry.row, keys(entry.table))]), entry]))
  const [then, today] = [byKey(before), byKey(now)]
  return {
    made: [...today].filter(([key]) => !then.has(key)).map(([, { table, row }]) => ({ table, row: only(row, keys(table)) })),
    gone: [...then].filter(([key]) => !today.has(key)).map(([, entry]) => entry),
    changed: [...then].flatMap(([key, { table, row }]) => {
      const other = today.get(key)?.row
      const columns = other ? Object.keys(row).filter((c) => row[c] !== other[c]) : []
      return columns.length ? [{ table, row: only(row, [...keys(table), ...columns]) }] : []
    })
  }
}

function goBack(db: Database.Database, { made, gone, changed }: WayBack): void {
  const keys = keysOf(db)
  const which = (table: string): string => keys(table).map((c) => `${c} = @${c}`).join(' AND ')
  for (const { table, row } of made) db.prepare(`DELETE FROM ${table} WHERE ${which(table)}`).run(row)
  insertRows(db, gone)
  for (const { table, row } of changed) {
    const columns = Object.keys(row).filter((c) => !keys(table).includes(c))
    try {
      db.prepare(`UPDATE ${table} SET ${columns.map((c) => `${c} = @${c}`).join()} WHERE ${which(table)}`).run(row)
    } catch {
      // It belonged to somebody who was deleted since.
    }
  }
}

/** The survivor with the choices made, and with what nobody was asked about where they
 *  have nothing of their own: call name, notes to a date, FamilySearch ID, confidential … */
function joined(survivor: Person, victim: Person, resolution: MergeResolution): Person {
  const additions = Object.entries(victim).filter(
    ([field, value]) => value && !survivor[field as keyof Person] && field !== 'verified'
  )
  const person: Person = { ...survivor, ...Object.fromEntries(additions), ...resolution }
  // How a photo is cropped goes with the photo.
  const photoOf = person.profilePhotoId === survivor.profilePhotoId ? survivor : victim
  return { ...person, profilePhotoCrop: photoOf.profilePhotoCrop }
}

/** Makes one person of two: whatever is about the victim is about the survivor from now on. */
export function mergePeople(survivorId: string, victimId: string, resolution: MergeResolution): MergeResult {
  if (survivorId === victimId) throw new Error('cannot merge a person with itself')
  const db = getDb()
  const survivor = People.get(survivorId)
  const victim = People.get(victimId)
  if (!survivor || !victim) throw new Error('person not found')

  const both = [survivorId, victimId]
  const families = (
    db.prepare('SELECT id FROM families WHERE husband_id IN (?, ?) OR wife_id IN (?, ?)').all(...both, ...both) as { id: string }[]
  ).map((family) => family.id)
  const before = rowsAbout(db, both, families)
  const defaultRoot = AppSettings.get('default_root_person_id')
  let auditSeq = 0

  setAudit(db, false)
  try {
    db.transaction(() => {
      People.update(survivorId, joined(survivor, victim, resolution))

      for (const { table, column, only = '1' } of mentions(db)) {
        db.prepare(`UPDATE OR IGNORE ${table} SET ${column} = ? WHERE ${column} = ? AND ${only}`).run(survivorId, victimId)
        // What is left the survivor has already.
        db.prepare(`DELETE FROM ${table} WHERE ${column} = ? AND ${only}`).run(victimId)
      }
      // Nobody is their own partner, godparent, witness or guest.
      for (const sql of [
        'UPDATE families SET wife_id = NULL WHERE husband_id = @id AND wife_id = @id',
        'DELETE FROM godparents WHERE person_id = @id AND godparent_id = @id',
        "DELETE FROM witnesses WHERE owner_type = 'person' AND owner_id = @id AND witness_id = @id",
        'DELETE FROM fact_participants WHERE person_id = @id AND participant_id = @id',
        "DELETE FROM event_participants WHERE person_id = @id AND event_id IN (SELECT id FROM events WHERE owner_type = 'person' AND owner_id = @id)"
      ])
        db.prepare(sql).run({ id: survivorId })

      // The victim's name lives on as another name of the survivor.
      const [given, surname] = [victim.givenName.trim(), victim.surname.trim()]
      const known =
        (given === survivor.givenName.trim() && surname === survivor.surname.trim()) ||
        db.prepare('SELECT 1 FROM aliases WHERE person_id = ? AND given_name = ? AND surname = ?').get(survivorId, given, surname)
      if ((given || surname) && !known) Aliases.create(survivorId, { givenName: given, surname, kind: 'aka' })

      if (defaultRoot === victimId) AppSettings.set('default_root_person_id', survivorId)
      db.prepare('DELETE FROM people WHERE id = ?').run(victimId)
      // Both may have been married to the same partner, who would now be there twice.
      repairFamilies(db, survivorId)

      const snapshot = { survivorId, victimId, defaultRoot, ...wayBack(db, before, rowsAbout(db, both, families)) }
      auditSeq = Number(
        db
          .prepare("INSERT INTO audit_log (entity, table_name, entity_id, action, label, before) VALUES ('merge', '__merge__', ?, 'update', ?, ?)")
          .run(survivorId, `${name(victim)} → ${name(survivor)}`, JSON.stringify(snapshot)).lastInsertRowid
      )
    })()
  } finally {
    setAudit(db, true)
  }
  return { survivorId, auditSeq }
}

/** What earlier versions remembered of a merge: all that was about the two, by table. */
const OLD_TABLES: Record<string, string> = {
  families: 'families',
  familyChildren: 'family_children',
  personDocuments: 'person_documents',
  citations: 'citations',
  noteLinks: 'note_links',
  aliases: 'aliases',
  occupations: 'occupations',
  godparents: 'godparents',
  events: 'events',
  researchLogs: 'research_logs',
  voiceNotes: 'voice_notes',
  famousVerdicts: 'famous_verdicts',
  boardNodes: 'board_nodes'
}

function wayBackFromOld(db: Database.Database, old: Record<string, unknown>): WayBack {
  const names = Object.keys(OLD_TABLES).filter((key) => Array.isArray(old[key]))
  const { survivor, victim } = old.people as { survivor: Row; victim: Row }
  const before: SnapshotRow[] = [
    { table: 'people', row: victim },
    { table: 'people', row: survivor },
    ...names.flatMap((key) => (old[key] as Row[]).map((row) => ({ table: OLD_TABLES[key], row })))
  ]
  const known = new Set(['people', ...names.map((key) => OLD_TABLES[key])])
  const cards = new Set(before.filter(({ table }) => table === 'board_nodes').map(({ row }) => row.id))
  const now = rowsAbout(db, [old.survivorId, old.victimId] as string[], (old.affectedFamilyIds as string[]) ?? [])
  return wayBack(
    db,
    before,
    // They said nothing about other tables, nor about what belongs to a family.
    now.filter(
      ({ table, row }) => known.has(table) && row.owner_type !== 'family' && (table !== 'board_nodes' || cards.has(row.id))
    )
  )
}

/** Reverses a merge from what its audit entry remembers. */
export function undoMerge(snapshot: Record<string, unknown>): void {
  const db = getDb()
  setAudit(db, false)
  try {
    db.transaction(() => {
      goBack(db, 'gone' in snapshot ? (snapshot as unknown as WayBack) : wayBackFromOld(db, snapshot))
      if (snapshot.defaultRoot === snapshot.victimId) AppSettings.set('default_root_person_id', snapshot.victimId as string)
    })()
  } finally {
    setAudit(db, true)
  }
}
