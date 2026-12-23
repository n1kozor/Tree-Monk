import { randomUUID } from 'crypto'
import type Database from 'better-sqlite3'
import { getDb } from './connection'
import { OWNED } from './familyRepair'
import { VoiceNotes } from './voiceNotes'
import type {
  AttributeInput,
  BoardEdge,
  BoardNode,
  BoardState,
  ChildRelation,
  ChildRelationPair,
  Collaboration,
  DocumentInput,
  EventParticipant,
  DocumentKind,
  DocumentRecord,
  Family,
  FamilyInput,
  Participation,
  Person,
  PersonAttribute,
  PersonInput,
  PersonPhotoTag,
  PhotoRegion,
  PhotoRegionInput,
  RelationshipType,
  Sex
} from '@shared/types'

const now = (): string => new Date().toISOString()
const uuid = (): string => randomUUID()

// ---------- People ----------

interface PersonRow {
  id: string
  gedcom_id: string | null
  fs_id: string | null
  given_name: string
  surname: string
  sex: string
  birth_date: string | null
  birth_place: string | null
  death_date: string | null
  death_place: string | null
  deceased: number
  illegitimate: number
  verified: number
  call_name: string | null
  patronymic: string | null
  name_prefix: string | null
  name_suffix: string | null
  stillborn: number
  is_private: number
  burial_date: string | null
  burial_place: string | null
  christening_date: string | null
  christening_place: string | null
  religion: string | null
  birth_note: string | null
  death_note: string | null
  christening_note: string | null
  burial_note: string | null
  occupation: string | null
  notes: string | null
  profile_photo_id: string | null
  profile_photo_crop: string | null
  created_at: string
  updated_at: string
}

/** A person is deceased if explicitly flagged, stillborn, OR a death date is recorded. */
function isDeceased(input: Pick<PersonInput, 'deceased' | 'deathDate' | 'stillborn'>): boolean {
  return Boolean(input.deceased) || Boolean(input.deathDate) || Boolean(input.stillborn)
}

function mapPerson(r: PersonRow): Person {
  return {
    id: r.id,
    gedcomId: r.gedcom_id,
    fsId: r.fs_id,
    givenName: r.given_name,
    surname: r.surname,
    sex: (r.sex as Sex) ?? 'U',
    birthDate: r.birth_date,
    birthPlace: r.birth_place,
    deathDate: r.death_date,
    deathPlace: r.death_place,
    deceased: Boolean(r.deceased) || Boolean(r.death_date),
    illegitimate: Boolean(r.illegitimate),
    verified: Boolean(r.verified),
    callName: r.call_name,
    patronymic: r.patronymic,
    namePrefix: r.name_prefix,
    nameSuffix: r.name_suffix,
    stillborn: Boolean(r.stillborn),
    isPrivate: Boolean(r.is_private),
    burialDate: r.burial_date,
    burialPlace: r.burial_place,
    christeningDate: r.christening_date,
    christeningPlace: r.christening_place,
    religion: r.religion,
    birthNote: r.birth_note,
    deathNote: r.death_note,
    christeningNote: r.christening_note,
    burialNote: r.burial_note,
    occupation: r.occupation,
    notes: r.notes,
    profilePhotoId: r.profile_photo_id,
    profilePhotoCrop: r.profile_photo_crop,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  }
}

type Parent = 'people' | 'documents'

const OF_FAMILY = "owner_type = 'family' AND owner_id = @id"

/** What goes with a family, itself included, each with the condition that finds it. What
 *  others point to comes before them. */
const ABOUT_FAMILY: readonly (readonly [table: string, condition: string])[] = [
  ['families', 'id = @id'],
  ['family_children', 'family_id = @id'],
  ...OWNED.map((table) => [table, OF_FAMILY] as const),
  ['event_participants', `event_id IN (SELECT id FROM events WHERE ${OF_FAMILY})`]
]

/** Deletes a family with everything told about it; the people stay. Returns what went. */
function takeFamily(db: Database.Database, id: string): SnapshotRow[] {
  const rows = ABOUT_FAMILY.flatMap(([table, condition]) => rowsWhere(db, table, condition, { id }))
  for (const [table, condition] of [...ABOUT_FAMILY].reverse())
    db.prepare(`DELETE FROM ${table} WHERE ${condition}`).run({ id })
  return rows
}

/** Whether a family says nothing: not more than one person in it, and not a word about it. */
function saysNothing(db: Database.Database, id: string): boolean {
  const told = OWNED.map((table) => `SELECT 1 FROM ${table} WHERE ${OF_FAMILY}`).join(' UNION ALL ')
  return !!db
    .prepare(
      `SELECT 1 FROM families WHERE id = @id
        AND (husband_id IS NOT NULL) + (wife_id IS NOT NULL)
          + (SELECT COUNT(*) FROM family_children WHERE family_id = @id) <= 1
        AND coalesce(marriage_date, '') = '' AND coalesce(marriage_place, '') = ''
        AND coalesce(notes, '') = '' AND marriage_order IS NULL AND relationship IS NULL
        AND NOT EXISTS (${told})`
    )
    .get({ id })
}

function rowsWhere(
  db: Database.Database,
  table: string,
  condition: string,
  params: Record<string, string>
): SnapshotRow[] {
  const rows = db.prepare(`SELECT * FROM ${table} WHERE ${condition}`).all(params) as SnapshotRow['row'][]
  return rows.map((row) => ({ table, row }))
}

/**
 * Every column that points to people or documents. Asked of the database itself, so
 * that a table added later is not forgotten: undo once lost names, jobs, godparents
 * and to-dos that way.
 */
export function columnsPointingTo(
  db: Database.Database,
  parent: Parent
): { table: string; column: string; cascades: boolean }[] {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]
  return tables.flatMap(({ name }) => {
    const keys = db.prepare(`PRAGMA foreign_key_list("${name}")`).all() as {
      table: string
      from: string
      on_delete: string
    }[]
    return keys
      .filter((key) => key.table === parent)
      .map((key) => ({ table: name, column: key.from, cascades: key.on_delete === 'CASCADE' }))
  })
}

/** The tables whose rows go when a person or a document goes, each with the condition
 *  that finds those of @id. */
function tablesAbout(db: Database.Database, parent: Parent): Map<string, string> {
  const found = new Map<string, string>()
  const add = (table: string, condition: string): void => {
    const known = found.get(table)
    found.set(table, known ? `${known} OR ${condition}` : condition)
  }
  for (const { table, column, cascades } of columnsPointingTo(db, parent))
    // Recordings come back only together with their sound.
    if (cascades && table !== 'voice_notes') add(table, `${column} = @id`)
  // Whose witness it is, a person's or a family's, no foreign key can say.
  if (parent === 'people') add('witnesses', "(owner_type = 'person' AND owner_id = @id)")
  return found
}

const rowsAbout = (db: Database.Database, parent: Parent, id: string): SnapshotRow[] =>
  [...tablesAbout(db, parent)].flatMap(([table, condition]) => rowsWhere(db, table, condition, { id }))

function putRowsBack(db: Database.Database, parent: Parent, rows: readonly SnapshotRow[]): void {
  const known = new Set([parent, ...ABOUT_FAMILY.map(([table]) => table), ...tablesAbout(db, parent).keys()])
  insertRows(db, rows.filter(({ table }) => known.has(table)))
}

/** Puts rows back where they were, those that are there again already excepted. */
export function insertRows(db: Database.Database, rows: readonly SnapshotRow[]): void {
  for (const { table, row } of rows) {
    const columns = (db.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[])
      .map((column) => column.name)
      .filter((name) => name in row)
    try {
      db.prepare(
        `INSERT OR IGNORE INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`
      ).run(Object.fromEntries(columns.map((c) => [c, row[c]])))
    } catch {
      // It points to somebody or something that was deleted since: the rest still returns.
    }
  }
}

export const People = {
  list(): Person[] {
    return getDb()
      .prepare('SELECT * FROM people ORDER BY surname, given_name')
      .all()
      .map((r) => mapPerson(r as PersonRow))
  },
  get(id: string): Person | null {
    const row = getDb().prepare('SELECT * FROM people WHERE id = ?').get(id) as
      | PersonRow
      | undefined
    return row ? mapPerson(row) : null
  },
  findByFsId(fsId: string): Person | null {
    const row = getDb().prepare('SELECT * FROM people WHERE fs_id = ?').get(fsId) as
      | PersonRow
      | undefined
    return row ? mapPerson(row) : null
  },
  create(input: PersonInput, id = uuid()): Person {
    const ts = now()
    getDb()
      .prepare(
        `INSERT INTO people (id, gedcom_id, fs_id, given_name, surname, sex, birth_date, birth_place,
          death_date, death_place, deceased, illegitimate, verified, call_name, patronymic, name_prefix, name_suffix, stillborn, is_private, burial_date, burial_place, christening_date, christening_place, religion, birth_note, death_note, christening_note, burial_note, occupation, notes, profile_photo_id, profile_photo_crop, created_at, updated_at)
         VALUES (@id, @gedcom_id, @fs_id, @given_name, @surname, @sex, @birth_date, @birth_place,
          @death_date, @death_place, @deceased, @illegitimate, @verified, @call_name, @patronymic, @name_prefix, @name_suffix, @stillborn, @is_private, @burial_date, @burial_place, @christening_date, @christening_place, @religion, @birth_note, @death_note, @christening_note, @burial_note, @occupation, @notes, @profile_photo_id, @profile_photo_crop, @created_at, @updated_at)`
      )
      .run({
        id,
        gedcom_id: input.gedcomId ?? null,
        fs_id: input.fsId ?? null,
        given_name: input.givenName ?? '',
        surname: input.surname ?? '',
        sex: input.sex ?? 'U',
        birth_date: input.birthDate ?? null,
        birth_place: input.birthPlace ?? null,
        death_date: input.deathDate ?? null,
        death_place: input.deathPlace ?? null,
        deceased: isDeceased(input) ? 1 : 0,
        illegitimate: input.illegitimate ? 1 : 0,
        verified: input.verified ? 1 : 0,
        call_name: input.callName ?? null,
        patronymic: input.patronymic ?? null,
        name_prefix: input.namePrefix ?? null,
        name_suffix: input.nameSuffix ?? null,
        stillborn: input.stillborn ? 1 : 0,
        is_private: input.isPrivate ? 1 : 0,
        burial_date: input.burialDate ?? null,
        burial_place: input.burialPlace ?? null,
        christening_date: input.christeningDate ?? null,
        christening_place: input.christeningPlace ?? null,
        religion: input.religion ?? null,
        birth_note: input.birthNote ?? null,
        death_note: input.deathNote ?? null,
        christening_note: input.christeningNote ?? null,
        burial_note: input.burialNote ?? null,
        occupation: input.occupation ?? null,
        notes: input.notes ?? null,
        profile_photo_id: input.profilePhotoId ?? null,
        profile_photo_crop: input.profilePhotoCrop ?? null,
        created_at: ts,
        updated_at: ts
      })
    return this.get(id)!
  },
  update(id: string, input: PersonInput): Person {
    const existing = this.get(id)
    if (!existing) throw new Error(`Person ${id} not found`)
    const merged = { ...existing, ...input }
    getDb()
      .prepare(
        `UPDATE people SET given_name=@given_name, surname=@surname, sex=@sex, birth_date=@birth_date,
          birth_place=@birth_place, death_date=@death_date, death_place=@death_place, deceased=@deceased, illegitimate=@illegitimate, verified=@verified,
          call_name=@call_name, patronymic=@patronymic, name_prefix=@name_prefix, name_suffix=@name_suffix, stillborn=@stillborn, is_private=@is_private,
          burial_date=@burial_date, burial_place=@burial_place,
          christening_date=@christening_date, christening_place=@christening_place, religion=@religion,
          birth_note=@birth_note, death_note=@death_note, christening_note=@christening_note, burial_note=@burial_note,
          occupation=@occupation, notes=@notes, profile_photo_id=@profile_photo_id,
          profile_photo_crop=@profile_photo_crop, gedcom_id=@gedcom_id,
          fs_id=@fs_id, updated_at=@updated_at WHERE id=@id`
      )
      .run({
        id,
        fs_id: merged.fsId ?? null,
        given_name: merged.givenName,
        surname: merged.surname,
        sex: merged.sex,
        birth_date: merged.birthDate,
        birth_place: merged.birthPlace,
        death_date: merged.deathDate,
        death_place: merged.deathPlace,
        deceased: isDeceased(merged) ? 1 : 0,
        illegitimate: merged.illegitimate ? 1 : 0,
        verified: merged.verified ? 1 : 0,
        call_name: merged.callName ?? null,
        patronymic: merged.patronymic ?? null,
        name_prefix: merged.namePrefix ?? null,
        name_suffix: merged.nameSuffix ?? null,
        stillborn: merged.stillborn ? 1 : 0,
        is_private: merged.isPrivate ? 1 : 0,
        burial_date: merged.burialDate,
        burial_place: merged.burialPlace,
        christening_date: merged.christeningDate,
        christening_place: merged.christeningPlace,
        religion: merged.religion,
        birth_note: merged.birthNote ?? null,
        death_note: merged.deathNote ?? null,
        christening_note: merged.christeningNote ?? null,
        burial_note: merged.burialNote ?? null,
        occupation: merged.occupation,
        notes: merged.notes,
        profile_photo_id: merged.profilePhotoId,
        profile_photo_crop: merged.profilePhotoCrop ?? null,
        gedcom_id: merged.gedcomId,
        updated_at: now()
      })
    return this.get(id)!
  },
  /**
   * Non-destructive merge for imports: fills ONLY empty fields from `input`,
   * never overwriting values the user already curated (e.g. geo-standardized
   * places). Also links stable ids (fs_id / gedcom_id) and lets `deceased`
   * advance to true. Returns true if anything actually changed.
   */
  fillFrom(id: string, input: PersonInput): boolean {
    const e = this.get(id)
    if (!e) return false
    const empty = (v: string | null): boolean => v === null || v === ''
    const next = {
      given_name: empty(e.givenName) && input.givenName ? input.givenName : e.givenName,
      surname: empty(e.surname) && input.surname ? input.surname : e.surname,
      sex: e.sex === 'U' && input.sex && input.sex !== 'U' ? input.sex : e.sex,
      birth_date: empty(e.birthDate) && input.birthDate ? input.birthDate : e.birthDate,
      birth_place: empty(e.birthPlace) && input.birthPlace ? input.birthPlace : e.birthPlace,
      death_date: empty(e.deathDate) && input.deathDate ? input.deathDate : e.deathDate,
      death_place: empty(e.deathPlace) && input.deathPlace ? input.deathPlace : e.deathPlace,
      deceased: e.deceased || input.deceased || !!input.deathDate || !!input.stillborn ? 1 : 0,
      call_name: empty(e.callName) && input.callName ? input.callName : e.callName,
      patronymic: empty(e.patronymic ?? null) && input.patronymic ? input.patronymic : e.patronymic ?? null,
      name_prefix: empty(e.namePrefix) && input.namePrefix ? input.namePrefix : e.namePrefix,
      name_suffix: empty(e.nameSuffix) && input.nameSuffix ? input.nameSuffix : e.nameSuffix,
      stillborn: e.stillborn || input.stillborn ? 1 : 0,
      is_private: e.isPrivate || input.isPrivate ? 1 : 0,
      burial_date: empty(e.burialDate) && input.burialDate ? input.burialDate : e.burialDate,
      burial_place: empty(e.burialPlace) && input.burialPlace ? input.burialPlace : e.burialPlace,
      christening_date: empty(e.christeningDate) && input.christeningDate ? input.christeningDate : e.christeningDate,
      christening_place: empty(e.christeningPlace) && input.christeningPlace ? input.christeningPlace : e.christeningPlace,
      religion: empty(e.religion) && input.religion ? input.religion : e.religion,
      birth_note: empty(e.birthNote) && input.birthNote ? input.birthNote : e.birthNote,
      death_note: empty(e.deathNote) && input.deathNote ? input.deathNote : e.deathNote,
      christening_note: empty(e.christeningNote) && input.christeningNote ? input.christeningNote : e.christeningNote,
      burial_note: empty(e.burialNote) && input.burialNote ? input.burialNote : e.burialNote,
      notes: empty(e.notes) && input.notes ? input.notes : e.notes,
      fs_id: e.fsId ?? input.fsId ?? null,
      gedcom_id: e.gedcomId ?? input.gedcomId ?? null
    }
    const changed =
      next.given_name !== e.givenName ||
      next.surname !== e.surname ||
      next.sex !== e.sex ||
      next.birth_date !== e.birthDate ||
      next.birth_place !== e.birthPlace ||
      next.death_date !== e.deathDate ||
      next.death_place !== e.deathPlace ||
      Boolean(next.deceased) !== e.deceased ||
      next.call_name !== e.callName ||
      next.patronymic !== (e.patronymic ?? null) ||
      next.name_prefix !== e.namePrefix ||
      next.name_suffix !== e.nameSuffix ||
      Boolean(next.stillborn) !== e.stillborn ||
      Boolean(next.is_private) !== e.isPrivate ||
      next.burial_date !== e.burialDate ||
      next.burial_place !== e.burialPlace ||
      next.christening_date !== e.christeningDate ||
      next.christening_place !== e.christeningPlace ||
      next.religion !== e.religion ||
      next.birth_note !== e.birthNote ||
      next.death_note !== e.deathNote ||
      next.christening_note !== e.christeningNote ||
      next.burial_note !== e.burialNote ||
      next.notes !== e.notes ||
      next.fs_id !== e.fsId ||
      next.gedcom_id !== e.gedcomId
    if (!changed) return false
    getDb()
      .prepare(
        `UPDATE people SET given_name=@given_name, surname=@surname, sex=@sex, birth_date=@birth_date,
          birth_place=@birth_place, death_date=@death_date, death_place=@death_place, deceased=@deceased,
          call_name=@call_name, patronymic=@patronymic, name_prefix=@name_prefix, name_suffix=@name_suffix, stillborn=@stillborn, is_private=@is_private,
          burial_date=@burial_date, burial_place=@burial_place,
          christening_date=@christening_date, christening_place=@christening_place, religion=@religion,
          birth_note=@birth_note, death_note=@death_note, christening_note=@christening_note, burial_note=@burial_note,
          notes=@notes, fs_id=@fs_id, gedcom_id=@gedcom_id, updated_at=@updated_at WHERE id=@id`
      )
      .run({ id, ...next, updated_at: now() })
    return true
  },
  /**
   * Authoritative merge for an EXPLICIT single-person sync: the source WINS for
   * every field it provides a value for (so a change on FamilySearch is pulled
   * in), but never wipes a local value with an empty source value. Returns true
   * if anything changed.
   */
  overwriteFrom(id: string, input: PersonInput): boolean {
    const e = this.get(id)
    if (!e) return false
    const pick = (val: string | null | undefined, cur: string | null): string | null =>
      val ? val : cur
    const next = {
      given_name: pick(input.givenName, e.givenName),
      surname: pick(input.surname, e.surname),
      sex: input.sex && input.sex !== 'U' ? input.sex : e.sex,
      birth_date: pick(input.birthDate, e.birthDate),
      birth_place: pick(input.birthPlace, e.birthPlace),
      death_date: pick(input.deathDate, e.deathDate),
      death_place: pick(input.deathPlace, e.deathPlace),
      deceased: e.deceased || input.deceased || !!input.deathDate || !!input.stillborn ? 1 : 0,
      call_name: pick(input.callName, e.callName),
      patronymic: pick(input.patronymic, e.patronymic ?? null),
      name_prefix: pick(input.namePrefix, e.namePrefix),
      name_suffix: pick(input.nameSuffix, e.nameSuffix),
      stillborn: e.stillborn || input.stillborn ? 1 : 0,
      is_private: e.isPrivate || input.isPrivate ? 1 : 0,
      burial_date: pick(input.burialDate, e.burialDate),
      burial_place: pick(input.burialPlace, e.burialPlace),
      christening_date: pick(input.christeningDate, e.christeningDate),
      christening_place: pick(input.christeningPlace, e.christeningPlace),
      religion: pick(input.religion, e.religion),
      birth_note: pick(input.birthNote, e.birthNote),
      death_note: pick(input.deathNote, e.deathNote),
      christening_note: pick(input.christeningNote, e.christeningNote),
      burial_note: pick(input.burialNote, e.burialNote),
      fs_id: input.fsId ?? e.fsId ?? null,
      gedcom_id: e.gedcomId ?? input.gedcomId ?? null
    }
    const changed =
      next.given_name !== e.givenName ||
      next.surname !== e.surname ||
      next.sex !== e.sex ||
      next.birth_date !== e.birthDate ||
      next.birth_place !== e.birthPlace ||
      next.death_date !== e.deathDate ||
      next.death_place !== e.deathPlace ||
      Boolean(next.deceased) !== e.deceased ||
      next.call_name !== e.callName ||
      next.patronymic !== (e.patronymic ?? null) ||
      next.name_prefix !== e.namePrefix ||
      next.name_suffix !== e.nameSuffix ||
      Boolean(next.stillborn) !== e.stillborn ||
      Boolean(next.is_private) !== e.isPrivate ||
      next.burial_date !== e.burialDate ||
      next.burial_place !== e.burialPlace ||
      next.christening_date !== e.christeningDate ||
      next.christening_place !== e.christeningPlace ||
      next.religion !== e.religion ||
      next.birth_note !== e.birthNote ||
      next.death_note !== e.deathNote ||
      next.christening_note !== e.christeningNote ||
      next.burial_note !== e.burialNote ||
      next.fs_id !== e.fsId
    if (!changed) return false
    getDb()
      .prepare(
        `UPDATE people SET given_name=@given_name, surname=@surname, sex=@sex, birth_date=@birth_date,
          birth_place=@birth_place, death_date=@death_date, death_place=@death_place, deceased=@deceased,
          call_name=@call_name, patronymic=@patronymic, name_prefix=@name_prefix, name_suffix=@name_suffix, stillborn=@stillborn, is_private=@is_private,
          burial_date=@burial_date, burial_place=@burial_place,
          christening_date=@christening_date, christening_place=@christening_place, religion=@religion,
          birth_note=@birth_note, death_note=@death_note, christening_note=@christening_note, burial_note=@burial_note,
          fs_id=@fs_id, gedcom_id=@gedcom_id, updated_at=@updated_at WHERE id=@id`
      )
      .run({ id, ...next, updated_at: now() })
    return true
  },
  /** Deletes a person, returning a full snapshot so the action can be undone. */
  remove(id: string): PersonSnapshot | null {
    const db = getDb()
    const person = this.get(id)
    if (!person) return null
    const familiesOf = (side: 'husband_id' | 'wife_id'): string[] =>
      (db.prepare(`SELECT id FROM families WHERE ${side} = ?`).all(id) as { id: string }[]).map((f) => f.id)
    const snapshot: PersonSnapshot = {
      person,
      husbandOf: familiesOf('husband_id'),
      wifeOf: familiesOf('wife_id'),
      rows: rowsAbout(db, 'people', id),
      // The rows cascade with the person; the platform layer sets the audio
      // aside (not deletes it) so an undo can bring the recordings back.
      voiceNotes: VoiceNotes.forSnapshot(id)
    }
    db.prepare('DELETE FROM people WHERE id = ?').run(id)
    // The witness OWNER side has no FK (it points at two tables) — clean it up
    // here; the witness side itself cascade-deletes with the person.
    db.prepare("DELETE FROM witnesses WHERE owner_type = 'person' AND owner_id = ?").run(id)
    // Deleting the person nulls their husband_id/wife_id (ON DELETE SET NULL) and
    // cascades their child links. A family with nobody left in it, or with one person
    // and nothing told about it, would linger on the tree as a nameless spouse, so
    // remove it (and remember it for undo).
    const nobodyLeft = db.prepare(
      `SELECT 1 FROM families WHERE id = @fid AND husband_id IS NULL AND wife_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM family_children WHERE family_id = @fid)`
    )
    for (const fid of new Set([...snapshot.husbandOf, ...snapshot.wifeOf]))
      // Before everything else: other rows point to it.
      if (nobodyLeft.get({ fid }) || saysNothing(db, fid)) snapshot.rows.unshift(...takeFamily(db, fid))
    return snapshot
  },
  /** Re-creates a person and all their relationships from a snapshot. */
  restore(snap: PersonSnapshot): void {
    const db = getDb()
    const p = snap.person
    // Every field of the person, not a hand-picked list: a list here once left
    // out the call name, patronymic, prefix/suffix, FamilySearch ID, the event
    // notes and the private/stillborn/verified flags, so undo blanked them.
    this.create(p, p.id)
    putRowsBack(db, 'people', snap.rows)
    for (const fid of snap.husbandOf)
      db.prepare('UPDATE families SET husband_id = ? WHERE id = ?').run(p.id, fid)
    for (const fid of snap.wifeOf)
      db.prepare('UPDATE families SET wife_id = ? WHERE id = ?').run(p.id, fid)
    // Only the notes whose audio the platform layer could put back.
    for (const v of snap.voiceNotes ?? []) VoiceNotes.restore({ ...v, personId: p.id })
  },
  findByGedcomId(gedcomId: string): Person | null {
    const row = getDb()
      .prepare('SELECT * FROM people WHERE gedcom_id = ?')
      .get(gedcomId) as PersonRow | undefined
    return row ? mapPerson(row) : null
  }
}

// ---------- Families ----------

interface FamilyRow {
  id: string
  gedcom_id: string | null
  husband_id: string | null
  wife_id: string | null
  marriage_date: string | null
  marriage_place: string | null
  marriage_order: number | null
  relationship: string | null
  notes: string | null
}

function childIdsOf(db: Database.Database, familyId: string): string[] {
  return db
    .prepare('SELECT child_id FROM family_children WHERE family_id = ? ORDER BY ordinal')
    .all(familyId)
    .map((r) => (r as { child_id: string }).child_id)
}

function mapFamily(db: Database.Database, r: FamilyRow): Family {
  const relations: Record<string, ChildRelationPair> = {}
  for (const row of db
    .prepare(
      `SELECT child_id, father_relation, mother_relation FROM family_children
        WHERE family_id = ? AND (father_relation IS NOT NULL OR mother_relation IS NOT NULL)`
    )
    .all(r.id) as { child_id: string; father_relation: string | null; mother_relation: string | null }[]) {
    relations[row.child_id] = {
      father: (row.father_relation as ChildRelation | null) ?? null,
      mother: (row.mother_relation as ChildRelation | null) ?? null
    }
  }
  return {
    id: r.id,
    gedcomId: r.gedcom_id,
    husbandId: r.husband_id,
    wifeId: r.wife_id,
    marriageDate: r.marriage_date,
    marriagePlace: r.marriage_place,
    marriageOrder: r.marriage_order,
    relationship: (r.relationship as RelationshipType | null) ?? null,
    notes: r.notes,
    childIds: childIdsOf(db, r.id),
    childRelations: relations
  }
}

function writeChildren(db: Database.Database, familyId: string, childIds: string[]): void {
  // Rewriting the rows must not lose each child's relation types (per-parent).
  const keep = new Map(
    (db
      .prepare(
        'SELECT child_id, relation, father_relation, mother_relation FROM family_children WHERE family_id = ?'
      )
      .all(familyId) as {
      child_id: string
      relation: string | null
      father_relation: string | null
      mother_relation: string | null
    }[]).map((r) => [r.child_id, r])
  )
  db.prepare('DELETE FROM family_children WHERE family_id = ?').run(familyId)
  const ins = db.prepare(
    `INSERT OR IGNORE INTO family_children (family_id, child_id, ordinal, relation, father_relation, mother_relation)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
  childIds.forEach((cid, i) => {
    const k = keep.get(cid)
    ins.run(familyId, cid, i, k?.relation ?? null, k?.father_relation ?? null, k?.mother_relation ?? null)
  })
}

export const Families = {
  list(): Family[] {
    const db = getDb()
    return db
      .prepare('SELECT * FROM families')
      .all()
      .map((r) => mapFamily(db, r as FamilyRow))
  },
  get(id: string): Family | null {
    const db = getDb()
    const row = db.prepare('SELECT * FROM families WHERE id = ?').get(id) as
      | FamilyRow
      | undefined
    return row ? mapFamily(db, row) : null
  },
  create(input: FamilyInput, id = uuid()): Family {
    const db = getDb()
    db.prepare(
      `INSERT INTO families (id, gedcom_id, husband_id, wife_id, marriage_date, marriage_place, marriage_order, relationship, notes)
       VALUES (@id, @gedcom_id, @husband_id, @wife_id, @marriage_date, @marriage_place, @marriage_order, @relationship, @notes)`
    ).run({
      id,
      gedcom_id: input.gedcomId ?? null,
      husband_id: input.husbandId ?? null,
      wife_id: input.wifeId ?? null,
      marriage_date: input.marriageDate ?? null,
      marriage_place: input.marriagePlace ?? null,
      marriage_order: input.marriageOrder ?? null,
      relationship: input.relationship ?? null,
      notes: input.notes ?? null
    })
    if (input.childIds) writeChildren(db, id, input.childIds)
    return this.get(id)!
  },
  update(id: string, input: FamilyInput): Family {
    const db = getDb()
    const existing = this.get(id)
    if (!existing) throw new Error(`Family ${id} not found`)
    const merged = { ...existing, ...input }
    db.prepare(
      `UPDATE families SET gedcom_id=@gedcom_id, husband_id=@husband_id, wife_id=@wife_id,
        marriage_date=@marriage_date, marriage_place=@marriage_place, marriage_order=@marriage_order,
        relationship=@relationship, notes=@notes WHERE id=@id`
    ).run({
      id,
      gedcom_id: merged.gedcomId,
      husband_id: merged.husbandId,
      wife_id: merged.wifeId,
      marriage_date: merged.marriageDate,
      marriage_place: merged.marriagePlace,
      marriage_order: merged.marriageOrder,
      relationship: merged.relationship ?? null,
      notes: merged.notes
    })
    if (input.childIds) writeChildren(db, id, input.childIds)
    return this.get(id)!
  },
  /** Deletes a couple with its events, witnesses, notes and citations, but none of the
   *  people. Returns what went, so that it can be undone. */
  remove(id: string): SnapshotRow[] {
    const db = getDb()
    return db.transaction(() => takeFamily(db, id))()
  },
  /** Puts back what `remove` returned. */
  restore(rows: readonly SnapshotRow[]): void {
    const db = getDb()
    db.transaction(() =>
      insertRows(db, rows.filter(({ table }) => ABOUT_FAMILY.some(([about]) => about === table)))
    )()
  },
  /** How a child relates to ONE parent of this family (GEDCOM PEDI / _FREL/_MREL);
   *  null = birth. `side: 'both'` sets father and mother together (add dialogs). */
  setChildRelation(
    familyId: string,
    childId: string,
    side: 'father' | 'mother' | 'both',
    relation: ChildRelation | null
  ): void {
    const sets =
      side === 'both'
        ? 'father_relation = @rel, mother_relation = @rel'
        : side === 'father'
          ? 'father_relation = @rel'
          : 'mother_relation = @rel'
    getDb()
      .prepare(`UPDATE family_children SET ${sets} WHERE family_id = @fid AND child_id = @cid`)
      .run({ rel: relation, fid: familyId, cid: childId })
  },
  findByGedcomId(gedcomId: string): Family | null {
    const db = getDb()
    const row = db.prepare('SELECT * FROM families WHERE gedcom_id = ?').get(gedcomId) as
      | FamilyRow
      | undefined
    return row ? mapFamily(db, row) : null
  },
  /**
   * The family a file means when it knows only one of the couple. Somebody can have had
   * children with two people nobody knows: only a child in common, or no children on one
   * of the two sides, makes it the same. In the second case it is none of those in `met`.
   */
  findByOneParent(
    husbandId: string | null,
    wifeId: string | null,
    childIds: readonly string[],
    met: ReadonlySet<string>
  ): Family | null {
    if (!husbandId && !wifeId) return null
    const db = getDb()
    const candidates = (
      db.prepare('SELECT * FROM families WHERE husband_id IS ? AND wife_id IS ?').all(husbandId, wifeId) as FamilyRow[]
    ).map((row) => mapFamily(db, row))
    const others = candidates.filter((f) => !met.has(f.id))
    return (
      candidates.find((f) => f.childIds.some((id) => childIds.includes(id))) ??
      others.find((f) => !f.childIds.length) ??
      (childIds.length ? null : others[0]) ??
      null
    )
  },
  /** Finds a family by its (husband, wife) pair — used to dedup on re-import. */
  findByParents(husbandId: string | null, wifeId: string | null): Family | null {
    if (!husbandId && !wifeId) return null
    const db = getDb()
    // `IS` so NULL parents compare correctly (unlike `=`).
    const row = db
      .prepare('SELECT * FROM families WHERE husband_id IS ? AND wife_id IS ?')
      .get(husbandId, wifeId) as FamilyRow | undefined
    return row ? mapFamily(db, row) : null
  }
}

// ---------- Documents ----------

interface DocumentRow {
  id: string
  title: string
  kind: string
  file_path: string
  mime_type: string | null
  date: string | null
  description: string | null
  created_at: string
}

function personIdsOf(db: Database.Database, documentId: string): string[] {
  return db
    .prepare('SELECT person_id FROM person_documents WHERE document_id = ?')
    .all(documentId)
    .map((r) => (r as { person_id: string }).person_id)
}

function mapDocument(db: Database.Database, r: DocumentRow): DocumentRecord {
  return {
    id: r.id,
    title: r.title,
    kind: r.kind as DocumentRecord['kind'],
    filePath: r.file_path,
    mimeType: r.mime_type,
    date: r.date,
    description: r.description,
    createdAt: r.created_at,
    personIds: personIdsOf(db, r.id)
  }
}

export const Documents = {
  list(): DocumentRecord[] {
    const db = getDb()
    return db
      .prepare('SELECT * FROM documents ORDER BY created_at DESC')
      .all()
      .map((r) => mapDocument(db, r as DocumentRow))
  },
  get(id: string): DocumentRecord | null {
    const db = getDb()
    const row = db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as
      | DocumentRow
      | undefined
    return row ? mapDocument(db, row) : null
  },
  listForPerson(personId: string): DocumentRecord[] {
    const db = getDb()
    return db
      .prepare(
        `SELECT d.* FROM documents d
         JOIN person_documents pd ON pd.document_id = d.id
         WHERE pd.person_id = ? ORDER BY d.created_at DESC`
      )
      .all(personId)
      .map((r) => mapDocument(db, r as DocumentRow))
  },
  create(
    input: DocumentInput & { filePath: string },
    id = uuid()
  ): DocumentRecord {
    const db = getDb()
    db.prepare(
      `INSERT INTO documents (id, title, kind, file_path, mime_type, date, description, created_at)
       VALUES (@id, @title, @kind, @file_path, @mime_type, @date, @description, @created_at)`
    ).run({
      id,
      title: input.title ?? '',
      kind: input.kind ?? 'other',
      file_path: input.filePath,
      mime_type: input.mimeType ?? null,
      date: input.date ?? null,
      description: input.description ?? null,
      created_at: now()
    })
    if (input.personIds) input.personIds.forEach((pid) => this.attach(id, pid))
    return this.get(id)!
  },
  update(id: string, input: DocumentInput): DocumentRecord {
    const db = getDb()
    const existing = this.get(id)
    if (!existing) throw new Error(`Document ${id} not found`)
    const merged = { ...existing, ...input }
    db.prepare(
      `UPDATE documents SET title=@title, kind=@kind, date=@date, description=@description WHERE id=@id`
    ).run({
      id,
      title: merged.title,
      kind: merged.kind,
      date: merged.date,
      description: merged.description
    })
    return this.get(id)!
  },
  /** Photo documents whose file is still a remote http(s) URL (awaiting download). */
  remotePhotos(): DocumentRecord[] {
    const db = getDb()
    return db
      .prepare("SELECT * FROM documents WHERE kind = 'photo' AND file_path LIKE 'http%' ORDER BY created_at")
      .all()
      .map((r) => mapDocument(db, r as DocumentRow))
  },
  /** Points a document at a now-local file (after a remote media download). */
  setFile(id: string, filePath: string, mimeType: string, kind: DocumentKind): void {
    getDb()
      .prepare('UPDATE documents SET file_path=@file_path, mime_type=@mime_type, kind=@kind WHERE id=@id')
      .run({ id, file_path: filePath, mime_type: mimeType, kind })
  },
  /** Deletes a document (keeping the media file) and returns a snapshot. */
  remove(id: string): DocumentSnapshot | null {
    const db = getDb()
    const document = this.get(id)
    if (!document) return null
    const rows = [...rowsWhere(db, 'documents', 'id = @id', { id }), ...rowsAbout(db, 'documents', id)]
    db.prepare('DELETE FROM documents WHERE id = ?').run(id)
    return { document, rows }
  },
  restore({ rows }: DocumentSnapshot): void {
    putRowsBack(getDb(), 'documents', rows)
  },
  attach(documentId: string, personId: string, eventTag?: string | null): void {
    if (eventTag === undefined) {
      // Plain attach: never touches an existing row's event tag.
      getDb()
        .prepare('INSERT OR IGNORE INTO person_documents (person_id, document_id) VALUES (?, ?)')
        .run(personId, documentId)
      return
    }
    getDb()
      .prepare(
        `INSERT INTO person_documents (person_id, document_id, event_tag) VALUES (?, ?, ?)
         ON CONFLICT(person_id, document_id) DO UPDATE SET event_tag = excluded.event_tag`
      )
      .run(personId, documentId, eventTag)
  },
  /** Per-attachment event tags for one person (documentId → BIRT/DEAT/… or null). */
  eventTagsForPerson(personId: string): { documentId: string; eventTag: string | null }[] {
    return (
      getDb()
        .prepare('SELECT document_id, event_tag FROM person_documents WHERE person_id = ?')
        .all(personId) as { document_id: string; event_tag: string | null }[]
    ).map((r) => ({ documentId: r.document_id, eventTag: r.event_tag }))
  },
  detach(documentId: string, personId: string): void {
    getDb()
      .prepare('DELETE FROM person_documents WHERE person_id = ? AND document_id = ?')
      .run(personId, documentId)
  },
  countForPerson(personId: string): number {
    const row = getDb()
      .prepare('SELECT COUNT(*) as n FROM person_documents WHERE person_id = ?')
      .get(personId) as { n: number }
    return row.n
  }
}

// ---------- Board ----------

interface BoardNodeRow {
  id: string
  board_id: string
  kind: string
  ref_id: string | null
  label: string | null
  content: string | null
  pos_x: number
  pos_y: number
  width: number | null
  height: number | null
  data: string
}

interface BoardEdgeRow {
  id: string
  board_id: string
  source: string
  target: string
  label: string | null
  data: string
}

function mapBoardNode(r: BoardNodeRow): BoardNode {
  return {
    id: r.id,
    boardId: r.board_id,
    kind: r.kind as BoardNode['kind'],
    refId: r.ref_id,
    label: r.label,
    content: r.content,
    posX: r.pos_x,
    posY: r.pos_y,
    width: r.width,
    height: r.height,
    data: safeJson(r.data)
  }
}

function safeJson(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s) as Record<string, unknown>
  } catch {
    return {}
  }
}

interface RegionRow {
  id: string
  document_id: string
  person_id: string | null
  label: string | null
  x: number
  y: number
  w: number
  h: number
  created_at: string
  pg: string | null
  ps: string | null
  psex: string | null
}

function mapRegion(r: RegionRow): PhotoRegion {
  const name = [r.pg, r.ps].map((s) => (s ?? '').trim()).filter(Boolean).join(' ')
  return {
    id: r.id,
    documentId: r.document_id,
    personId: r.person_id,
    label: r.label,
    x: r.x,
    y: r.y,
    w: r.w,
    h: r.h,
    createdAt: r.created_at,
    personName: r.person_id ? name || null : null,
    personSex: r.psex
  }
}

const REGION_SELECT =
  `SELECT r.id, r.document_id, r.person_id, r.label, r.x, r.y, r.w, r.h, r.created_at,
          p.given_name AS pg, p.surname AS ps, p.sex AS psex
   FROM photo_regions r LEFT JOIN people p ON p.id = r.person_id`

export const PhotoRegions = {
  forDocument(documentId: string): PhotoRegion[] {
    return (
      getDb()
        .prepare(`${REGION_SELECT} WHERE r.document_id = ? ORDER BY r.created_at, r.rowid`)
        .all(documentId) as RegionRow[]
    ).map(mapRegion)
  },
  forPerson(personId: string): PersonPhotoTag[] {
    return (
      getDb()
        .prepare(
          `SELECT r.id, r.document_id, r.person_id, r.label, r.x, r.y, r.w, r.h, r.created_at,
                  p.given_name AS pg, p.surname AS ps, p.sex AS psex, d.title AS dtitle
           FROM photo_regions r
           JOIN documents d ON d.id = r.document_id
           LEFT JOIN people p ON p.id = r.person_id
           WHERE r.person_id = ? ORDER BY r.created_at`
        )
        .all(personId) as (RegionRow & { dtitle: string })[]
    ).map((r) => ({ ...mapRegion(r), documentTitle: r.dtitle }))
  },
  get(id: string): PhotoRegion | null {
    const r = getDb().prepare(`${REGION_SELECT} WHERE r.id = ?`).get(id) as RegionRow | undefined
    return r ? mapRegion(r) : null
  },
  create(input: PhotoRegionInput, id = uuid()): PhotoRegion {
    getDb()
      .prepare(
        `INSERT INTO photo_regions (id, document_id, person_id, label, x, y, w, h, created_at)
         VALUES (@id, @document_id, @person_id, @label, @x, @y, @w, @h, @created_at)`
      )
      .run({
        id,
        document_id: input.documentId,
        person_id: input.personId ?? null,
        label: input.label ?? null,
        x: input.x,
        y: input.y,
        w: input.w,
        h: input.h,
        created_at: new Date().toISOString()
      })
    return this.get(id)!
  },
  update(id: string, patch: Partial<PhotoRegionInput>): PhotoRegion | null {
    const existing = this.get(id)
    if (!existing) return null
    getDb()
      .prepare(
        `UPDATE photo_regions SET person_id = @person_id, label = @label, x = @x, y = @y, w = @w, h = @h WHERE id = @id`
      )
      .run({
        id,
        person_id: patch.personId !== undefined ? patch.personId : existing.personId,
        label: patch.label !== undefined ? patch.label : existing.label,
        x: patch.x ?? existing.x,
        y: patch.y ?? existing.y,
        w: patch.w ?? existing.w,
        h: patch.h ?? existing.h
      })
    return this.get(id)
  },
  remove(id: string): void {
    getDb().prepare('DELETE FROM photo_regions WHERE id = ?').run(id)
  }
}

export const Board = {
  get(boardId = 'main'): BoardState {
    const db = getDb()
    const nodes = db
      .prepare('SELECT * FROM board_nodes WHERE board_id = ?')
      .all(boardId)
      .map((r) => mapBoardNode(r as BoardNodeRow))
    const edges = db
      .prepare('SELECT * FROM board_edges WHERE board_id = ?')
      .all(boardId)
      .map((r) => {
        const e = r as BoardEdgeRow
        return {
          id: e.id,
          boardId: e.board_id,
          source: e.source,
          target: e.target,
          label: e.label,
          data: safeJson(e.data)
        } satisfies BoardEdge
      })
    return { nodes, edges }
  },
  saveNode(node: BoardNode): void {
    getDb()
      .prepare(
        `INSERT INTO board_nodes (id, board_id, kind, ref_id, label, content, pos_x, pos_y, width, height, data)
         VALUES (@id, @board_id, @kind, @ref_id, @label, @content, @pos_x, @pos_y, @width, @height, @data)
         ON CONFLICT(id) DO UPDATE SET kind=@kind, ref_id=@ref_id, label=@label, content=@content,
           pos_x=@pos_x, pos_y=@pos_y, width=@width, height=@height, data=@data`
      )
      .run({
        id: node.id,
        board_id: node.boardId,
        kind: node.kind,
        ref_id: node.refId,
        label: node.label,
        content: node.content,
        pos_x: node.posX,
        pos_y: node.posY,
        width: node.width,
        height: node.height,
        data: JSON.stringify(node.data ?? {})
      })
  },
  removeNode(id: string): void {
    const db = getDb()
    db.prepare('DELETE FROM board_nodes WHERE id = ?').run(id)
    db.prepare('DELETE FROM board_edges WHERE source = ? OR target = ?').run(id, id)
  },
  saveEdge(edge: BoardEdge): void {
    getDb()
      .prepare(
        `INSERT INTO board_edges (id, board_id, source, target, label, data)
         VALUES (@id, @board_id, @source, @target, @label, @data)
         ON CONFLICT(id) DO UPDATE SET source=@source, target=@target, label=@label, data=@data`
      )
      .run({
        id: edge.id,
        board_id: edge.boardId,
        source: edge.source,
        target: edge.target,
        label: edge.label,
        data: JSON.stringify(edge.data ?? {})
      })
  },
  removeEdge(id: string): void {
    getDb().prepare('DELETE FROM board_edges WHERE id = ?').run(id)
  }
}

// ---------- Places (gazetteer from GEDCOM coordinates) ----------

export interface PlaceRow {
  name: string
  lat: number
  lon: number
  place_type?: string | null
  parent_name?: string | null
  gov_id?: string | null
  /** Canonical form of this spelling ("Csány, Heves, Hungary" → "Csány, Heves,
   *  Magyarország"). Records keep their raw text; consumers group through this. */
  canonical?: string | null
}

// ---------- App settings (key/value) ----------

export const AppSettings = {
  get(key: string): string | null {
    const r = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as
      | { value: string | null }
      | undefined
    return r?.value ?? null
  },
  set(key: string, value: string | null): void {
    getDb()
      .prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value'
      )
      .run(key, value)
  }
}

// ---------- Boards ----------

import type {
  Alias,
  AliasInput,
  BoardMeta,
  Citation,
  CitationDetail,
  DocumentSnapshot,
  EventInput,
  EventRecord,
  NoteRecord,
  Occupation,
  OccupationInput,
  PersonSnapshot,
  Repository,
  ResearchLog,
  ResearchLogInput,
  ResearchResult,
  SnapshotRow,
  Source,
  Todo,
  TodoInput,
  TodoPriority
} from '@shared/types'

export const Boards = {
  list(): BoardMeta[] {
    const rows = getDb()
      .prepare('SELECT id, name, ordinal, created_at FROM boards ORDER BY ordinal, created_at')
      .all() as { id: string; name: string; ordinal: number; created_at: string }[]
    if (rows.length === 0) {
      // Seed the default board on first use.
      const ts = now()
      getDb()
        .prepare('INSERT INTO boards (id, name, ordinal, created_at) VALUES (?, ?, 0, ?)')
        .run('main', 'Board 1', ts)
      return [{ id: 'main', name: 'Board 1', ordinal: 0, createdAt: ts }]
    }
    return rows.map((r) => ({ id: r.id, name: r.name, ordinal: r.ordinal, createdAt: r.created_at }))
  },
  create(name: string): BoardMeta {
    const id = uuid()
    const ts = now()
    const ord =
      (getDb().prepare('SELECT COALESCE(MAX(ordinal), -1) + 1 AS n FROM boards').get() as { n: number })
        .n ?? 0
    getDb()
      .prepare('INSERT INTO boards (id, name, ordinal, created_at) VALUES (?, ?, ?, ?)')
      .run(id, name, ord, ts)
    return { id, name, ordinal: ord, createdAt: ts }
  },
  rename(id: string, name: string): void {
    getDb().prepare('UPDATE boards SET name = ? WHERE id = ?').run(name, id)
  },
  remove(id: string): void {
    const db = getDb()
    db.prepare('DELETE FROM board_nodes WHERE board_id = ?').run(id)
    db.prepare('DELETE FROM board_edges WHERE board_id = ?').run(id)
    db.prepare('DELETE FROM boards WHERE id = ?').run(id)
  },
  /** Duplicates a board with all its nodes and edges (remapping ids). */
  duplicate(srcId: string, name: string): BoardMeta {
    const db = getDb()
    const board = this.create(name)
    const idMap = new Map<string, string>()
    const nodes = db.prepare('SELECT * FROM board_nodes WHERE board_id = ?').all(srcId) as Record<
      string,
      unknown
    >[]
    const insN = db.prepare(
      `INSERT INTO board_nodes (id, board_id, kind, ref_id, label, content, pos_x, pos_y, width, height, data)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    for (const n of nodes) {
      const nid = uuid()
      idMap.set(n.id as string, nid)
      insN.run(
        nid,
        board.id,
        n.kind,
        n.ref_id,
        n.label,
        n.content,
        n.pos_x,
        n.pos_y,
        n.width,
        n.height,
        n.data
      )
    }
    const edges = db.prepare('SELECT * FROM board_edges WHERE board_id = ?').all(srcId) as Record<
      string,
      unknown
    >[]
    const insE = db.prepare(
      'INSERT INTO board_edges (id, board_id, source, target, label, data) VALUES (?, ?, ?, ?, ?, ?)'
    )
    for (const e of edges) {
      const s = idMap.get(e.source as string)
      const t = idMap.get(e.target as string)
      if (s && t) insE.run(uuid(), board.id, s, t, e.label, e.data)
    }
    return board
  }
}

// ---------- Repositories / Sources / Notes / Citations ----------

export const Repositories = {
  upsert(input: Omit<Repository, 'id'> & { id?: string }): Repository {
    const db = getDb()
    const existing = input.gedcomId
      ? (db.prepare('SELECT id FROM repositories WHERE gedcom_id = ?').get(input.gedcomId) as
          | { id: string }
          | undefined)
      : undefined
    const id = existing?.id ?? input.id ?? uuid()
    db.prepare(
      `INSERT INTO repositories (id, gedcom_id, name, address) VALUES (@id, @gedcom_id, @name, @address)
       ON CONFLICT(id) DO UPDATE SET gedcom_id=@gedcom_id, name=@name, address=@address`
    ).run({ id, gedcom_id: input.gedcomId ?? null, name: input.name ?? '', address: input.address ?? null })
    return { id, gedcomId: input.gedcomId ?? null, name: input.name ?? '', address: input.address ?? null }
  },
  findByGedcomId(gedcomId: string): Repository | null {
    const r = getDb().prepare('SELECT * FROM repositories WHERE gedcom_id = ?').get(gedcomId) as
      | { id: string; gedcom_id: string | null; name: string; address: string | null }
      | undefined
    return r ? { id: r.id, gedcomId: r.gedcom_id, name: r.name, address: r.address } : null
  },
  /** Every repository — the GEDCOM export writes them as REPO records. */
  list(): Repository[] {
    return (
      getDb().prepare('SELECT * FROM repositories ORDER BY name COLLATE NOCASE').all() as {
        id: string
        gedcom_id: string | null
        name: string
        address: string | null
      }[]
    ).map((r) => ({ id: r.id, gedcomId: r.gedcom_id, name: r.name, address: r.address }))
  }
}

export const Sources = {
  /** Every source, title-ordered — the "attach an existing source" picker. */
  list(): Source[] {
    return (getDb().prepare('SELECT * FROM sources ORDER BY title COLLATE NOCASE').all() as {
      id: string
      gedcom_id: string | null
      title: string
      author: string | null
      publication: string | null
      repository_id: string | null
      text: string | null
      record_date: string | null
    }[]).map((r) => ({
      id: r.id,
      gedcomId: r.gedcom_id,
      title: r.title,
      author: r.author,
      publication: r.publication,
      repositoryId: r.repository_id,
      text: r.text,
      recordDate: r.record_date
    }))
  },
  upsert(input: Omit<Source, 'id'> & { id?: string }): Source {
    const db = getDb()
    const existing = input.gedcomId
      ? (db.prepare('SELECT id FROM sources WHERE gedcom_id = ?').get(input.gedcomId) as
          | { id: string }
          | undefined)
      : undefined
    const id = existing?.id ?? input.id ?? uuid()
    db.prepare(
      `INSERT INTO sources (id, gedcom_id, title, author, publication, repository_id, text, record_date)
       VALUES (@id, @gedcom_id, @title, @author, @publication, @repository_id, @text, @record_date)
       ON CONFLICT(id) DO UPDATE SET gedcom_id=@gedcom_id, title=@title, author=@author,
         publication=@publication, repository_id=@repository_id, text=@text,
         record_date=COALESCE(@record_date, record_date)`
    ).run({
      id,
      gedcom_id: input.gedcomId ?? null,
      title: input.title ?? '',
      author: input.author ?? null,
      publication: input.publication ?? null,
      repository_id: input.repositoryId ?? null,
      text: input.text ?? null,
      record_date: input.recordDate ?? null
    })
    return { ...input, id, gedcomId: input.gedcomId ?? null } as Source
  },
  /** Patch selected columns of a source (only the provided keys are written). */
  update(
    id: string,
    f: Partial<Pick<Source, 'title' | 'author' | 'publication' | 'text' | 'recordDate'>>
  ): void {
    const set: string[] = []
    const vals: Record<string, unknown> = { id }
    if (f.title !== undefined) (set.push('title=@title'), (vals.title = f.title ?? ''))
    if (f.author !== undefined) (set.push('author=@author'), (vals.author = f.author ?? null))
    if (f.publication !== undefined)
      (set.push('publication=@publication'), (vals.publication = f.publication ?? null))
    if (f.text !== undefined) (set.push('text=@text'), (vals.text = f.text ?? null))
    if (f.recordDate !== undefined)
      (set.push('record_date=@record_date'), (vals.record_date = f.recordDate ?? null))
    if (!set.length) return
    getDb()
      .prepare(`UPDATE sources SET ${set.join(', ')} WHERE id=@id`)
      .run(vals)
  },
  findByGedcomId(gedcomId: string): Source | null {
    const r = getDb().prepare('SELECT * FROM sources WHERE gedcom_id = ?').get(gedcomId) as
      | {
          id: string
          gedcom_id: string | null
          title: string
          author: string | null
          publication: string | null
          repository_id: string | null
          text: string | null
        }
      | undefined
    return r
      ? {
          id: r.id,
          gedcomId: r.gedcom_id,
          title: r.title,
          author: r.author,
          publication: r.publication,
          repositoryId: r.repository_id,
          text: r.text
        }
      : null
  }
}

export const Notes = {
  create(text: string, gedcomId: string | null = null, id = uuid()): NoteRecord {
    getDb()
      .prepare('INSERT OR REPLACE INTO notes (id, gedcom_id, text) VALUES (?, ?, ?)')
      .run(id, gedcomId, text)
    return { id, gedcomId, text }
  },
  findByGedcomId(gedcomId: string): NoteRecord | null {
    const r = getDb().prepare('SELECT * FROM notes WHERE gedcom_id = ?').get(gedcomId) as
      | { id: string; gedcom_id: string | null; text: string }
      | undefined
    return r ? { id: r.id, gedcomId: r.gedcom_id, text: r.text } : null
  },
  link(noteId: string, ownerType: string, ownerId: string): void {
    getDb()
      .prepare('INSERT OR IGNORE INTO note_links (note_id, owner_type, owner_id) VALUES (?, ?, ?)')
      .run(noteId, ownerType, ownerId)
  },
  forOwner(ownerType: string, ownerId: string): NoteRecord[] {
    return getDb()
      .prepare(
        `SELECT n.* FROM notes n JOIN note_links l ON l.note_id = n.id
         WHERE l.owner_type = ? AND l.owner_id = ?`
      )
      .all(ownerType, ownerId)
      .map((x) => {
        const r = x as { id: string; gedcom_id: string | null; text: string }
        return { id: r.id, gedcomId: r.gedcom_id, text: r.text }
      })
  }
}

export const Citations = {
  create(c: Omit<Citation, 'id'>, id = uuid()): Citation {
    getDb()
      .prepare(
        `INSERT INTO citations (id, source_id, owner_type, owner_id, event_tag, page, quality, note)
         VALUES (@id, @source_id, @owner_type, @owner_id, @event_tag, @page, @quality, @note)`
      )
      .run({
        id,
        source_id: c.sourceId ?? null,
        owner_type: c.ownerType,
        owner_id: c.ownerId,
        event_tag: c.eventTag ?? null,
        page: c.page ?? null,
        quality: c.quality ?? null,
        note: c.note ?? null
      })
    return { ...c, id }
  },
  /** Attach an EXISTING source to another person (a second citation for the same
   *  source). Idempotent: no-op if that person already cites this source for the
   *  same fact. */
  attachSource(sourceId: string, personId: string, eventTag: string | null): void {
    const dup = getDb()
      .prepare(
        "SELECT 1 FROM citations WHERE owner_type = 'person' AND owner_id = ? AND source_id = ? AND event_tag IS ? LIMIT 1"
      )
      .get(personId, sourceId, eventTag ?? null)
    if (dup) return
    this.create({ sourceId, ownerType: 'person', ownerId: personId, eventTag, page: null, quality: null, note: null })
  },
  /** Person ids that cite a given source — "who is this source attached to". */
  peopleForSource(sourceId: string): string[] {
    return (
      getDb()
        .prepare("SELECT DISTINCT owner_id FROM citations WHERE owner_type = 'person' AND source_id = ?")
        .all(sourceId) as { owner_id: string }[]
    ).map((r) => r.owner_id)
  },
  /** Everyone with at least one source behind them. */
  citedPeople(): string[] {
    return (
      getDb().prepare("SELECT DISTINCT owner_id FROM citations WHERE owner_type = 'person'").all() as {
        owner_id: string
      }[]
    ).map((r) => r.owner_id)
  },
  /** Remove a person's citation(s) for a given source (detach without deleting
   *  the source, which other people may still cite). */
  detachSource(sourceId: string, personId: string): void {
    getDb()
      .prepare("DELETE FROM citations WHERE owner_type = 'person' AND owner_id = ? AND source_id = ?")
      .run(personId, sourceId)
  },
  forOwner(ownerType: string, ownerId: string): CitationDetail[] {
    return getDb()
      .prepare(
        `SELECT c.*, s.title AS s_title, s.author AS s_author, s.publication AS s_pub,
                s.text AS s_text, s.record_date AS s_date, r.name AS r_name
         FROM citations c
         LEFT JOIN sources s ON s.id = c.source_id
         LEFT JOIN repositories r ON r.id = s.repository_id
         WHERE c.owner_type = ? AND c.owner_id = ?
         ORDER BY c.event_tag`
      )
      .all(ownerType, ownerId)
      .map((x) => {
        const r = x as Record<string, unknown>
        return {
          id: r.id as string,
          sourceId: (r.source_id as string) ?? null,
          ownerType: r.owner_type as 'person' | 'family',
          ownerId: r.owner_id as string,
          eventTag: (r.event_tag as string) ?? null,
          page: (r.page as string) ?? null,
          quality: (r.quality as string) ?? null,
          note: (r.note as string) ?? null,
          sourceTitle: (r.s_title as string) ?? 'Untitled source',
          sourceAuthor: (r.s_author as string) ?? null,
          sourcePublication: (r.s_pub as string) ?? null,
          sourceText: (r.s_text as string) ?? null,
          repositoryName: (r.r_name as string) ?? null,
          recordDate: (r.s_date as string) ?? null
        }
      })
  },
  /** The source id a citation points to (null when it has none). */
  sourceIdOf(id: string): string | null {
    const r = getDb().prepare('SELECT source_id FROM citations WHERE id = ?').get(id) as
      | { source_id: string | null }
      | undefined
    return r?.source_id ?? null
  },
  /** Patch selected citation columns (only the provided keys are written). */
  update(
    id: string,
    f: Partial<Pick<Citation, 'sourceId' | 'eventTag' | 'page' | 'quality' | 'note'>>
  ): void {
    const set: string[] = []
    const vals: Record<string, unknown> = { id }
    if (f.sourceId !== undefined) (set.push('source_id=@source_id'), (vals.source_id = f.sourceId ?? null))
    if (f.eventTag !== undefined) (set.push('event_tag=@event_tag'), (vals.event_tag = f.eventTag ?? null))
    if (f.page !== undefined) (set.push('page=@page'), (vals.page = f.page ?? null))
    if (f.quality !== undefined) (set.push('quality=@quality'), (vals.quality = f.quality ?? null))
    if (f.note !== undefined) (set.push('note=@note'), (vals.note = f.note ?? null))
    if (!set.length) return
    getDb()
      .prepare(`UPDATE citations SET ${set.join(', ')} WHERE id=@id`)
      .run(vals)
  },
  /** Delete a citation. The source row is kept (it may be shared). */
  remove(id: string): void {
    getDb().prepare('DELETE FROM citations WHERE id = ?').run(id)
  }
}

export const Places = {
  upsert(name: string, lat: number, lon: number): void {
    const key = name.trim()
    if (!key || !Number.isFinite(lat) || !Number.isFinite(lon)) return
    getDb()
      .prepare(
        `INSERT INTO places (name, lat, lon) VALUES (?, ?, ?)
         ON CONFLICT(name) DO UPDATE SET lat=excluded.lat, lon=excluded.lon`
      )
      .run(key, lat, lon)
  },
  list(): PlaceRow[] {
    return getDb().prepare('SELECT * FROM places').all() as PlaceRow[]
  },
  /** Point a raw spelling at its canonical form (mapping only — no record is
   *  ever rewritten; see geo.standardizePlaces). */
  setCanonical(name: string, canonical: string): void {
    getDb().prepare('UPDATE places SET canonical = ? WHERE name = ?').run(canonical.trim() || null, name.trim())
  },
  /** GEDCOM-derived place metadata (GEDCOM-L `_LOC` records). The GOV
   *  id always wins — the source file is the authority on its own registry —
   *  but canonical only fills an EMPTY slot, so a hand-curated mapping is
   *  never clobbered by a re-import. No-op for places the gazetteer doesn't
   *  hold (rows require coordinates). */
  adoptGedcomMeta(name: string, meta: { govId?: string | null; canonical?: string | null }): void {
    const key = name.trim()
    if (!key) return
    const db = getDb()
    if (meta.govId?.trim())
      db.prepare('UPDATE places SET gov_id = ? WHERE name = ?').run(meta.govId.trim(), key)
    if (meta.canonical?.trim())
      db.prepare('UPDATE places SET canonical = ? WHERE name = ? AND canonical IS NULL').run(
        meta.canonical.trim(),
        key
      )
  },
  get(name: string): PlaceRow | null {
    return (
      (getDb().prepare('SELECT * FROM places WHERE name = ?').get(name.trim()) as
        | PlaceRow
        | undefined) ?? null
    )
  },
  /** Hierarchy/GOV metadata for a place — never touches lat/lon. */
  setMeta(
    name: string,
    meta: { placeType?: string | null; parentName?: string | null; govId?: string | null }
  ): void {
    const key = name.trim()
    if (!key) return
    getDb()
      .prepare('UPDATE places SET place_type = ?, parent_name = ?, gov_id = ? WHERE name = ?')
      .run(meta.placeType?.trim() || null, meta.parentName?.trim() || null, meta.govId?.trim() || null, key)
  },
  /** The hierarchy chain upward from a place ("Falu → Járás → Megye → Ország"),
   *  starting with the place itself. Cycle-guarded. */
  hierarchy(name: string): PlaceRow[] {
    const chain: PlaceRow[] = []
    const seen = new Set<string>()
    let cur: PlaceRow | null = this.get(name)
    while (cur && !seen.has(cur.name) && chain.length < 12) {
      chain.push(cur)
      seen.add(cur.name)
      cur = cur.parent_name ? this.get(cur.parent_name) : null
    }
    return chain
  }
}

// ---------- Aliases ----------

interface AliasRow {
  id: string
  person_id: string
  given_name: string
  surname: string
  kind: string | null
  note: string | null
}
const mapAlias = (r: AliasRow): Alias => ({
  id: r.id,
  personId: r.person_id,
  givenName: r.given_name,
  surname: r.surname,
  kind: r.kind,
  note: r.note
})

export const Aliases = {
  all(): Alias[] {
    return getDb().prepare('SELECT * FROM aliases').all().map((r) => mapAlias(r as AliasRow))
  },
  forPerson(personId: string): Alias[] {
    return getDb()
      .prepare('SELECT * FROM aliases WHERE person_id = ? ORDER BY surname, given_name')
      .all(personId)
      .map((r) => mapAlias(r as AliasRow))
  },
  create(personId: string, input: AliasInput, id = uuid()): Alias {
    getDb()
      .prepare(
        `INSERT INTO aliases (id, person_id, given_name, surname, kind, note)
         VALUES (@id, @person_id, @given_name, @surname, @kind, @note)`
      )
      .run({
        id,
        person_id: personId,
        given_name: input.givenName ?? '',
        surname: input.surname ?? '',
        kind: input.kind ?? null,
        note: input.note ?? null
      })
    return { id, personId, givenName: input.givenName ?? '', surname: input.surname ?? '', kind: input.kind ?? null, note: input.note ?? null }
  },
  remove(id: string): void {
    getDb().prepare('DELETE FROM aliases WHERE id = ?').run(id)
  }
}

// ---------- Godparents (keresztszülők) ----------
// A pure join: a person → the people who are their godparents. The reverse
// direction (whose godparent is this person) is read with `godchildrenOf`.

export const Godparents = {
  /** The godparent person-ids for a person, in display order. */
  forPerson(personId: string): string[] {
    return getDb()
      .prepare('SELECT godparent_id FROM godparents WHERE person_id = ? ORDER BY ordinal, rowid')
      .all(personId)
      .map((r) => (r as { godparent_id: string }).godparent_id)
  },
  /** The people for whom this person is a godparent. */
  godchildrenOf(personId: string): string[] {
    return getDb()
      .prepare('SELECT person_id FROM godparents WHERE godparent_id = ? ORDER BY rowid')
      .all(personId)
      .map((r) => (r as { person_id: string }).person_id)
  },
  add(personId: string, godparentId: string): void {
    if (personId === godparentId) return // a person can't be their own godparent
    const ord =
      (getDb().prepare('SELECT COALESCE(MAX(ordinal), -1) + 1 AS n FROM godparents WHERE person_id = ?').get(personId) as {
        n: number
      }).n
    getDb()
      .prepare('INSERT OR IGNORE INTO godparents (person_id, godparent_id, ordinal) VALUES (?, ?, ?)')
      .run(personId, godparentId, ord)
  },
  remove(personId: string, godparentId: string): void {
    getDb().prepare('DELETE FROM godparents WHERE person_id = ? AND godparent_id = ?').run(personId, godparentId)
  }
}

// ---------- Event participants (megosztott események szereplői) ----------
// Gramps-style shared events: any person can take part in an event with a
// free-form role (pap, bába, adományozó…). Both sides cascade-delete.

export const EventParticipants = {
  forEvent(eventId: string): EventParticipant[] {
    return (
      getDb()
        .prepare('SELECT person_id, role FROM event_participants WHERE event_id = ? ORDER BY ordinal, rowid')
        .all(eventId) as { person_id: string; role: string | null }[]
    ).map((r) => ({ personId: r.person_id, role: r.role }))
  },
  /** Add or update one participant (upsert on the event+person pair). */
  set(eventId: string, personId: string, role: string | null): void {
    const ord =
      (getDb()
        .prepare('SELECT COALESCE(MAX(ordinal), -1) + 1 AS n FROM event_participants WHERE event_id = ?')
        .get(eventId) as { n: number }).n
    getDb()
      .prepare(
        `INSERT INTO event_participants (event_id, person_id, role, ordinal) VALUES (?, ?, ?, ?)
         ON CONFLICT(event_id, person_id) DO UPDATE SET role = excluded.role`
      )
      .run(eventId, personId, role?.trim() || null, ord)
  },
  remove(eventId: string, personId: string): void {
    getDb().prepare('DELETE FROM event_participants WHERE event_id = ? AND person_id = ?').run(eventId, personId)
  },
  /** Reverse view: every event a person participates in, with owner context. */
  forPerson(personId: string): Participation[] {
    return (
      getDb()
        .prepare(
          `SELECT p.event_id, p.role, e.owner_type, e.owner_id, e.type, e.date, e.place
             FROM event_participants p JOIN events e ON e.id = p.event_id
            WHERE p.person_id = ?
            ORDER BY (e.date IS NULL OR e.date = ''), e.date`
        )
        .all(personId) as {
        event_id: string
        role: string | null
        owner_type: string
        owner_id: string
        type: string
        date: string | null
        place: string | null
      }[]
    ).map((r) => ({
      eventId: r.event_id,
      role: r.role,
      ownerType: r.owner_type as 'person' | 'family',
      ownerId: r.owner_id,
      type: r.type,
      date: r.date,
      place: r.place
    }))
  }
}

// ---------- Attributes (szabad tény-mezők: FACT/TYPE) ----------

interface AttributeRow {
  id: string
  person_id: string
  key: string
  value: string | null
  ordinal: number
}

export const Attributes = {
  forPerson(personId: string): PersonAttribute[] {
    return (
      getDb()
        .prepare('SELECT * FROM attributes WHERE person_id = ? ORDER BY ordinal, rowid')
        .all(personId) as AttributeRow[]
    ).map((r) => ({ id: r.id, personId: r.person_id, key: r.key, value: r.value }))
  },
  create(personId: string, input: AttributeInput, id = uuid()): PersonAttribute {
    const ord =
      (getDb()
        .prepare('SELECT COALESCE(MAX(ordinal), -1) + 1 AS n FROM attributes WHERE person_id = ?')
        .get(personId) as { n: number }).n
    getDb()
      .prepare('INSERT INTO attributes (id, person_id, key, value, ordinal) VALUES (?, ?, ?, ?, ?)')
      .run(id, personId, input.key.trim(), input.value?.trim() || null, ord)
    return { id, personId, key: input.key.trim(), value: input.value?.trim() || null }
  },
  update(id: string, input: AttributeInput): void {
    getDb()
      .prepare('UPDATE attributes SET key = ?, value = ? WHERE id = ?')
      .run(input.key.trim(), input.value?.trim() || null, id)
  },
  remove(id: string): void {
    getDb().prepare('DELETE FROM attributes WHERE id = ?').run(id)
  }
}

// ---------- Witnesses (tanúk) ----------
// A pure join: christening witnesses belong to a person, marriage witnesses to
// a family. The witness side cascade-deletes with the person; the owner side is
// cleaned up explicitly by People.remove / Families.remove.

export type WitnessOwnerType = 'person' | 'family'

/**
 * People who took part in a VITAL fact, with a role: the midwife at a birth,
 * the officiating priest at a christening or burial, the certifying doctor at a
 * death. Keyed by the GEDCOM tag of the fact, so the same person can have a
 * different midwife and priest without inventing a synthetic event for each.
 */
export const FactParticipants = {
  /** Participants of one fact, in display order. */
  forFact(personId: string, factTag: string): { personId: string; role: string | null }[] {
    return getDb()
      .prepare(
        'SELECT participant_id, role FROM fact_participants WHERE person_id = ? AND fact_tag = ? ORDER BY ordinal, rowid'
      )
      .all(personId, factTag)
      .map((r) => {
        const row = r as { participant_id: string; role: string | null }
        return { personId: row.participant_id, role: row.role }
      })
  },
  add(personId: string, factTag: string, participantId: string, role: string | null): void {
    if (personId === participantId) return // nobody assists at their own birth
    const ord = (
      getDb()
        .prepare(
          'SELECT COALESCE(MAX(ordinal), -1) + 1 AS n FROM fact_participants WHERE person_id = ? AND fact_tag = ?'
        )
        .get(personId, factTag) as { n: number }
    ).n
    getDb()
      .prepare(
        `INSERT INTO fact_participants (person_id, fact_tag, participant_id, role, ordinal)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(person_id, fact_tag, participant_id) DO UPDATE SET role = excluded.role`
      )
      .run(personId, factTag, participantId, role?.trim() || null, ord)
  },
  remove(personId: string, factTag: string, participantId: string): void {
    getDb()
      .prepare('DELETE FROM fact_participants WHERE person_id = ? AND fact_tag = ? AND participant_id = ?')
      .run(personId, factTag, participantId)
  }
}

export const Witnesses = {
  /** The witness person-ids for an owner, in display order. */
  forOwner(ownerType: WitnessOwnerType, ownerId: string): string[] {
    return getDb()
      .prepare('SELECT witness_id FROM witnesses WHERE owner_type = ? AND owner_id = ? ORDER BY ordinal, rowid')
      .all(ownerType, ownerId)
      .map((r) => (r as { witness_id: string }).witness_id)
  },
  add(ownerType: WitnessOwnerType, ownerId: string, witnessId: string): void {
    if (ownerType === 'person' && ownerId === witnessId) return // can't witness your own christening
    const ord =
      (getDb()
        .prepare('SELECT COALESCE(MAX(ordinal), -1) + 1 AS n FROM witnesses WHERE owner_type = ? AND owner_id = ?')
        .get(ownerType, ownerId) as { n: number }).n
    getDb()
      .prepare('INSERT OR IGNORE INTO witnesses (owner_type, owner_id, witness_id, ordinal) VALUES (?, ?, ?, ?)')
      .run(ownerType, ownerId, witnessId, ord)
  },
  remove(ownerType: WitnessOwnerType, ownerId: string, witnessId: string): void {
    getDb()
      .prepare('DELETE FROM witnesses WHERE owner_type = ? AND owner_id = ? AND witness_id = ?')
      .run(ownerType, ownerId, witnessId)
  }
}

// Where a new row should land in a hand-ordered list. A DATED row slots into its
// chronological place (before the first later-dated row, using the same string
// compare the list is sorted by); an UNDATED row appends to the end. Callers then
// shift `ordinal >= result` up by one and insert at `result`. `whereSql`/`params`
// scope it to one owner (a person, or an event owner). Table/column names are
// internal constants — never user input — so string-building the SQL is safe.
function insertOrdinal(
  db: Database.Database,
  table: string,
  whereSql: string,
  params: unknown[],
  dateCol: string,
  date: string | null
): number {
  const rows = db
    .prepare(`SELECT ${dateCol} AS d, ordinal FROM ${table} WHERE ${whereSql} ORDER BY ordinal`)
    .all(...params) as { d: string | null; ordinal: number }[]
  const maxOrd = rows.length ? rows[rows.length - 1].ordinal : -1
  const nd = (date ?? '').trim()
  if (!nd) return maxOrd + 1 // undated → append to the end
  for (const r of rows) {
    const rd = (r.d ?? '').trim()
    if (rd && rd > nd) return r.ordinal // slot before the first later-dated row
  }
  return maxOrd + 1
}

// ---------- Occupations ----------

interface OccupationRow {
  id: string
  person_id: string
  title: string
  start_date: string | null
  end_date: string | null
  note: string | null
}
const mapOccupation = (r: OccupationRow): Occupation => ({
  id: r.id,
  personId: r.person_id,
  title: r.title,
  startDate: r.start_date,
  endDate: r.end_date,
  note: r.note
})

export const Occupations = {
  all(): Occupation[] {
    return getDb().prepare('SELECT * FROM occupations').all().map((r) => mapOccupation(r as OccupationRow))
  },
  forPerson(personId: string): Occupation[] {
    // Fully manual order: `ordinal` is authoritative, so any entry — dated or not
    // — can be dragged anywhere (e.g. an undated job between two dated ones). The
    // ordinals are seeded from the chronological order on first launch, so the
    // default stays date-sorted until the user rearranges. start_date/title only
    // break ties between equal ordinals.
    return getDb()
      .prepare(
        'SELECT * FROM occupations WHERE person_id = ? ORDER BY ordinal, (start_date IS NULL), start_date, title'
      )
      .all(personId)
      .map((r) => mapOccupation(r as OccupationRow))
  },
  create(personId: string, input: OccupationInput, id = uuid()): Occupation {
    const db = getDb()
    // A dated entry slots into its chronological place (so adding one keeps the
    // list sorted); an undated entry appends to the end, ready to drag into place.
    const ord = insertOrdinal(db, 'occupations', 'person_id = ?', [personId], 'start_date', input.startDate ?? null)
    db.prepare(
      'UPDATE occupations SET ordinal = ordinal + 1 WHERE person_id = ? AND ordinal >= ?'
    ).run(personId, ord)
    db.prepare(
      `INSERT INTO occupations (id, person_id, title, start_date, end_date, note, ordinal)
         VALUES (@id, @person_id, @title, @start_date, @end_date, @note, @ordinal)`
    ).run({
      id,
      person_id: personId,
      title: input.title ?? '',
      start_date: input.startDate ?? null,
      end_date: input.endDate ?? null,
      note: input.note ?? null,
      ordinal: ord
    })
    return this.get(id)!
  },
  /** Persist a manual order: writes ordinal = index for the given ids. */
  reorder(ids: string[]): void {
    const db = getDb()
    const upd = db.prepare('UPDATE occupations SET ordinal = ? WHERE id = ?')
    db.transaction((list: string[]) => list.forEach((id, i) => upd.run(i, id)))(ids)
  },
  get(id: string): Occupation | null {
    const row = getDb().prepare('SELECT * FROM occupations WHERE id = ?').get(id) as
      | OccupationRow
      | undefined
    return row ? mapOccupation(row) : null
  },
  update(id: string, input: OccupationInput): Occupation {
    const existing = this.get(id)
    if (!existing) throw new Error(`Occupation ${id} not found`)
    const merged = { ...existing, ...input }
    getDb()
      .prepare(
        `UPDATE occupations SET title=@title, start_date=@start_date, end_date=@end_date, note=@note WHERE id=@id`
      )
      .run({
        id,
        title: merged.title,
        start_date: merged.startDate,
        end_date: merged.endDate,
        note: merged.note
      })
    return this.get(id)!
  },
  remove(id: string): void {
    getDb().prepare('DELETE FROM occupations WHERE id = ?').run(id)
  },
  /** Drops every occupation of a person — used before a re-import to avoid dupes. */
  removeForPerson(personId: string): void {
    getDb().prepare('DELETE FROM occupations WHERE person_id = ?').run(personId)
  }
}

// ---------- Collaboration (FamilySearch discussions) ----------

interface CollaborationRow {
  id: string
  person_id: string
  title: string | null
  body: string
  created_at: string | null
}
const mapCollaboration = (r: CollaborationRow): Collaboration => ({
  id: r.id,
  personId: r.person_id,
  title: r.title,
  body: r.body,
  createdAt: r.created_at
})

export const Collaborations = {
  forPerson(personId: string): Collaboration[] {
    return getDb()
      .prepare('SELECT * FROM collaborations WHERE person_id = ? ORDER BY (created_at IS NULL), created_at DESC')
      .all(personId)
      .map((r) => mapCollaboration(r as CollaborationRow))
  },
  removeForPerson(personId: string): void {
    getDb().prepare('DELETE FROM collaborations WHERE person_id = ?').run(personId)
  },
  /** Replace a person's discussions with a fresh set (FamilySearch is the source
   *  of truth; ids come from FamilySearch so re-imports stay stable). */
  replaceForPerson(
    personId: string,
    items: { id?: string | null; title?: string | null; body: string; createdAt?: string | null }[]
  ): void {
    const db = getDb()
    const tx = db.transaction(() => {
      db.prepare('DELETE FROM collaborations WHERE person_id = ?').run(personId)
      const ins = db.prepare(
        `INSERT OR REPLACE INTO collaborations (id, person_id, title, body, created_at)
         VALUES (@id, @person_id, @title, @body, @created_at)`
      )
      for (const it of items) {
        const body = (it.body ?? '').trim()
        if (!body) continue
        ins.run({
          id: it.id || uuid(),
          person_id: personId,
          title: it.title ?? null,
          body,
          created_at: it.createdAt ?? null
        })
      }
    })
    tx()
  }
}

// ---------- Life events / facts ----------

interface EventRow {
  id: string
  owner_type: string
  owner_id: string
  type: string
  date: string | null
  end_date: string | null
  place: string | null
  value: string | null
  note: string | null
}

const mapEvent = (r: EventRow): EventRecord => ({
  id: r.id,
  ownerType: r.owner_type === 'family' ? 'family' : 'person',
  ownerId: r.owner_id,
  type: r.type,
  date: r.date,
  endDate: r.end_date,
  place: r.place,
  value: r.value,
  note: r.note
})

export const Events = {
  /** Distinct non-empty place strings across all person events (residences etc.)
   *  — used by geocoding/standardization so those places land on the map too. */
  placeStrings(): string[] {
    return (
      getDb()
        .prepare(
          `SELECT DISTINCT trim(place) AS p FROM events
            WHERE owner_type = 'person' AND place IS NOT NULL AND trim(place) <> ''`
        )
        .all() as { p: string }[]
    ).map((r) => r.p)
  },
  forOwner(ownerType: 'person' | 'family', ownerId: string): EventRecord[] {
    // Fully manual order: `ordinal` is authoritative, so any event — dated or not
    // — can be dragged anywhere (e.g. an undated event between two dated ones).
    // Ordinals are seeded from the chronological order on first launch, so the
    // default stays date-sorted until rearranged. date/type only break ties.
    return getDb()
      .prepare(
        `SELECT * FROM events WHERE owner_type = ? AND owner_id = ?
         ORDER BY ordinal, (date IS NULL OR date = ''), date, type`
      )
      .all(ownerType, ownerId)
      .map((r) => mapEvent(r as EventRow))
  },
  forPerson(personId: string): EventRecord[] {
    return this.forOwner('person', personId)
  },
  /** Every family-owned event in one query — the Families page needs the
   *  divorce/separation dates of the whole tree, not one family at a time. */
  forAllFamilies(): EventRecord[] {
    return getDb()
      .prepare(
        `SELECT * FROM events WHERE owner_type = 'family'
         ORDER BY owner_id, ordinal, (date IS NULL OR date = ''), date, type`
      )
      .all()
      .map((r) => mapEvent(r as EventRow))
  },
  create(ownerType: 'person' | 'family', ownerId: string, input: EventInput, id = uuid()): EventRecord {
    const db = getDb()
    // A dated event slots into its chronological place; an undated one appends to
    // the end, ready to drag into position.
    const nextOrdinal = insertOrdinal(
      db,
      'events',
      'owner_type = ? AND owner_id = ?',
      [ownerType, ownerId],
      'date',
      input.date ?? null
    )
    db.prepare('UPDATE events SET ordinal = ordinal + 1 WHERE owner_type = ? AND owner_id = ? AND ordinal >= ?').run(
      ownerType,
      ownerId,
      nextOrdinal
    )
    db.prepare(
        `INSERT INTO events (id, owner_type, owner_id, type, date, end_date, place, value, note, fs_key, ordinal)
         VALUES (@id, @owner_type, @owner_id, @type, @date, @end_date, @place, @value, @note, @fs_key, @ordinal)`
      )
      .run({
        id,
        owner_type: ownerType,
        owner_id: ownerId,
        type: input.type ?? 'other',
        date: input.date ?? null,
        end_date: input.endDate ?? null,
        place: input.place ?? null,
        value: input.value ?? null,
        note: input.note ?? null,
        fs_key: null,
        ordinal: nextOrdinal
      })
    return this.get(id)!
  },
  /** Persist a manual order: writes ordinal = index for the given ids. */
  reorder(ids: string[]): void {
    const db = getDb()
    const upd = db.prepare('UPDATE events SET ordinal = ? WHERE id = ?')
    db.transaction((list: string[]) => list.forEach((id, i) => upd.run(i, id)))(ids)
  },
  get(id: string): EventRecord | null {
    const row = getDb().prepare('SELECT * FROM events WHERE id = ?').get(id) as EventRow | undefined
    return row ? mapEvent(row) : null
  },
  update(id: string, input: EventInput): EventRecord {
    const existing = this.get(id)
    if (!existing) throw new Error(`Event ${id} not found`)
    const merged = { ...existing, ...input }
    getDb()
      .prepare(`UPDATE events SET type=@type, date=@date, end_date=@end_date, place=@place, value=@value, note=@note WHERE id=@id`)
      .run({ id, type: merged.type, date: merged.date, end_date: merged.endDate ?? null, place: merged.place, value: merged.value, note: merged.note })
    return this.get(id)!
  },
  remove(id: string): void {
    getDb().prepare('DELETE FROM events WHERE id = ?').run(id)
  },
  /**
   * Idempotent import insert: skips a row that already exists for this owner with
   * the same fs_key, so a re-import never duplicates events. Returns true if a row
   * was inserted.
   */
  importOnce(ownerType: 'person' | 'family', ownerId: string, fsKey: string, input: EventInput): boolean {
    const db = getDb()
    const dup = db
      .prepare('SELECT 1 FROM events WHERE owner_type = ? AND owner_id = ? AND fs_key = ? LIMIT 1')
      .get(ownerType, ownerId, fsKey)
    if (dup) return false
    // Slot the imported event chronologically (undated → end), same as a hand-add,
    // so imports land in date order under the manual-ordinal sort.
    const ord = insertOrdinal(
      db,
      'events',
      'owner_type = ? AND owner_id = ?',
      [ownerType, ownerId],
      'date',
      input.date ?? null
    )
    db.prepare('UPDATE events SET ordinal = ordinal + 1 WHERE owner_type = ? AND owner_id = ? AND ordinal >= ?').run(
      ownerType,
      ownerId,
      ord
    )
    db.prepare(
      `INSERT INTO events (id, owner_type, owner_id, type, date, end_date, place, value, note, fs_key, ordinal)
       VALUES (@id, @owner_type, @owner_id, @type, @date, @end_date, @place, @value, @note, @fs_key, @ordinal)`
    ).run({
      id: uuid(),
      owner_type: ownerType,
      owner_id: ownerId,
      type: input.type ?? 'other',
      date: input.date ?? null,
      end_date: input.endDate ?? null,
      place: input.place ?? null,
      value: input.value ?? null,
      note: input.note ?? null,
      fs_key: fsKey,
      ordinal: ord
    })
    return true
  }
}

// ---------- Dismissed data-issue anomalies ----------

export const DismissedIssues = {
  all(): Set<string> {
    return new Set(
      getDb()
        .prepare('SELECT key FROM dismissed_issues')
        .all()
        .map((r) => (r as { key: string }).key)
    )
  },
  add(key: string): void {
    getDb().prepare('INSERT OR IGNORE INTO dismissed_issues (key) VALUES (?)').run(key)
  },
  list(): string[] {
    return (getDb().prepare('SELECT key FROM dismissed_issues').all() as { key: string }[]).map((r) => r.key)
  },
  remove(key: string): void {
    getDb().prepare('DELETE FROM dismissed_issues WHERE key = ?').run(key)
  }
}

// ---------- Research logs ----------

interface ResearchRow {
  id: string
  person_id: string | null
  date: string
  title: string
  repository: string | null
  source_desc: string | null
  date_range: string | null
  result: string
  detail: string | null
  created_at: string
}
const mapResearch = (r: ResearchRow): ResearchLog => ({
  id: r.id,
  personId: r.person_id,
  date: r.date,
  title: r.title,
  repository: r.repository,
  sourceDesc: r.source_desc,
  dateRange: r.date_range,
  result: (r.result as ResearchResult) ?? 'negative',
  detail: r.detail,
  createdAt: r.created_at
})

export const ResearchLogs = {
  all(): ResearchLog[] {
    return getDb().prepare('SELECT * FROM research_logs ORDER BY date DESC').all().map((r) => mapResearch(r as ResearchRow))
  },
  forPerson(personId: string): ResearchLog[] {
    return getDb()
      .prepare('SELECT * FROM research_logs WHERE person_id = ? ORDER BY date DESC')
      .all(personId)
      .map((r) => mapResearch(r as ResearchRow))
  },
  create(input: ResearchLogInput, id = uuid()): ResearchLog {
    const createdAt = now()
    getDb()
      .prepare(
        `INSERT INTO research_logs (id, person_id, date, title, repository, source_desc, date_range, result, detail, created_at)
         VALUES (@id, @person_id, @date, @title, @repository, @source_desc, @date_range, @result, @detail, @created_at)`
      )
      .run({
        id,
        person_id: input.personId ?? null,
        date: input.date ?? createdAt.slice(0, 10),
        title: input.title ?? '',
        repository: input.repository ?? null,
        source_desc: input.sourceDesc ?? null,
        date_range: input.dateRange ?? null,
        result: input.result ?? 'negative',
        detail: input.detail ?? null,
        created_at: createdAt
      })
    return mapResearch(getDb().prepare('SELECT * FROM research_logs WHERE id = ?').get(id) as ResearchRow)
  },
  update(id: string, input: Partial<ResearchLogInput>): ResearchLog | null {
    const existing = getDb().prepare('SELECT * FROM research_logs WHERE id = ?').get(id) as ResearchRow | undefined
    if (!existing) return null
    getDb()
      .prepare(
        `UPDATE research_logs SET
           person_id=@person_id, date=@date, title=@title, repository=@repository, source_desc=@source_desc,
           date_range=@date_range, result=@result, detail=@detail
         WHERE id=@id`
      )
      .run({
        id,
        person_id: input.personId !== undefined ? input.personId : existing.person_id,
        date: input.date ?? existing.date,
        title: input.title ?? existing.title,
        repository: input.repository ?? existing.repository,
        source_desc: input.sourceDesc ?? existing.source_desc,
        date_range: input.dateRange ?? existing.date_range,
        result: input.result ?? existing.result,
        detail: input.detail ?? existing.detail
      })
    return mapResearch(getDb().prepare('SELECT * FROM research_logs WHERE id = ?').get(id) as ResearchRow)
  },
  remove(id: string): void {
    getDb().prepare('DELETE FROM research_logs WHERE id = ?').run(id)
  }
}

interface TodoRow {
  id: string
  title: string
  note: string | null
  done: number
  priority: string
  due_date: string | null
  created_at: string
  updated_at: string
}

const mapTodo = (r: TodoRow, personIds: string[]): Todo => ({
  id: r.id,
  title: r.title,
  note: r.note,
  done: r.done === 1,
  priority: (r.priority as TodoPriority) || 'normal',
  dueDate: r.due_date,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  personIds
})

/** People a to-do is attached to → shown on the person's profile. */
function setTodoPeople(id: string, personIds: string[]): void {
  const db = getDb()
  const tx = db.transaction((pids: string[]) => {
    db.prepare('DELETE FROM todo_people WHERE todo_id = ?').run(id)
    const ins = db.prepare('INSERT OR IGNORE INTO todo_people (todo_id, person_id) VALUES (?, ?)')
    for (const pid of pids) ins.run(id, pid)
  })
  tx(personIds)
}

export const Todos = {
  all(): Todo[] {
    const db = getDb()
    const rows = db
      .prepare(
        `SELECT * FROM todos
         ORDER BY done ASC,
                  CASE priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END ASC,
                  (due_date IS NULL OR due_date = '') ASC, due_date ASC,
                  created_at DESC`
      )
      .all() as TodoRow[]
    const links = db.prepare('SELECT todo_id, person_id FROM todo_people').all() as {
      todo_id: string
      person_id: string
    }[]
    const byTodo = new Map<string, string[]>()
    for (const l of links) {
      const arr = byTodo.get(l.todo_id) ?? []
      arr.push(l.person_id)
      byTodo.set(l.todo_id, arr)
    }
    return rows.map((r) => mapTodo(r, byTodo.get(r.id) ?? []))
  },
  get(id: string): Todo | null {
    const row = getDb().prepare('SELECT * FROM todos WHERE id = ?').get(id) as TodoRow | undefined
    if (!row) return null
    const pids = (
      getDb().prepare('SELECT person_id FROM todo_people WHERE todo_id = ?').all(id) as {
        person_id: string
      }[]
    ).map((r) => r.person_id)
    return mapTodo(row, pids)
  },
  create(input: TodoInput, id = uuid()): Todo {
    const ts = now()
    getDb()
      .prepare(
        `INSERT INTO todos (id, title, note, done, priority, due_date, created_at, updated_at)
         VALUES (@id, @title, @note, @done, @priority, @due_date, @created_at, @updated_at)`
      )
      .run({
        id,
        title: input.title ?? '',
        note: input.note ?? null,
        done: input.done ? 1 : 0,
        priority: input.priority ?? 'normal',
        due_date: input.dueDate ?? null,
        created_at: ts,
        updated_at: ts
      })
    setTodoPeople(id, input.personIds ?? [])
    return this.get(id)!
  },
  update(id: string, input: TodoInput): Todo | null {
    const existing = getDb().prepare('SELECT * FROM todos WHERE id = ?').get(id) as TodoRow | undefined
    if (!existing) return null
    getDb()
      .prepare(
        `UPDATE todos SET
           title=@title, note=@note, done=@done, priority=@priority,
           due_date=@due_date, updated_at=@updated_at
         WHERE id=@id`
      )
      .run({
        id,
        title: input.title ?? existing.title,
        note: input.note !== undefined ? input.note : existing.note,
        done: input.done !== undefined ? (input.done ? 1 : 0) : existing.done,
        priority: input.priority ?? existing.priority,
        due_date: input.dueDate !== undefined ? input.dueDate : existing.due_date,
        updated_at: now()
      })
    if (input.personIds !== undefined) setTodoPeople(id, input.personIds)
    return this.get(id)
  },
  remove(id: string): void {
    getDb().prepare('DELETE FROM todos WHERE id = ?').run(id)
  }
}
