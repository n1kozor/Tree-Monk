import { beforeEach, describe, expect, it, vi } from 'vitest'
import initSqlJs from 'sql.js'
import { WasmDatabase } from '../../../web/sqlite-adapter'
import { applyAuditSchema, Audit } from '../audit'
import { applyMigrations } from '../migrations'
import { SCHEMA_SQL } from '../schema'

let db: WasmDatabase
vi.mock('../connection', () => ({ getDb: () => db, mediaDir: () => '/media' }))

const { AppSettings, Documents, Families, People } = await import('../repo')
const { mergePeople, undoMerge } = await import('../duplicates')

type Row = Record<string, string | number | null>

/** Every table with everything in it, but for the history and when a record was last touched. */
function everything(): Record<string, Row[]> {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'audit%' AND name NOT LIKE 'sqlite%'")
    .all() as { name: string }[]
  return Object.fromEntries(
    tables.map(({ name }) => {
      const rows = (db.prepare(`SELECT * FROM "${name}"`).all() as Row[]).map((row) =>
        name === 'people' ? { ...row, created_at: null, updated_at: null } : row
      )
      return [name, rows.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))]
    })
  )
}

beforeEach(async () => {
  const SQL = await initSqlJs()
  db = new WasmDatabase(new SQL.Database())
  db.exec(SCHEMA_SQL)
  applyMigrations(db as unknown as Parameters<typeof applyMigrations>[0])
  applyAuditSchema(db as unknown as Parameters<typeof applyAuditSchema>[0])
  db.exec('PRAGMA foreign_keys = ON')
  const at = "'2020-01-01T00:00:00.000Z'"
  for (const id of ['anna', 'husband', 'child', 'father', 'neighbour'])
    db.exec(
      `INSERT INTO people (id, given_name, surname, sex, created_at, updated_at) VALUES ('${id}', '${id}', 'Kis', 'U', ${at}, ${at})`
    )
  db.exec(`
    INSERT INTO families (id, husband_id, marriage_date) VALUES ('home', 'father', '1870');
    INSERT INTO family_children (family_id, child_id, ordinal, father_relation) VALUES ('home', 'anna', 1, 'adopted');
    INSERT INTO families (id, husband_id, wife_id, relationship) VALUES ('marriage', 'husband', 'anna', 'partner');
    INSERT INTO family_children (family_id, child_id) VALUES ('marriage', 'child');
    INSERT INTO families (id, wife_id, relationship, notes) VALUES ('alone', 'anna', 'none', 'ismeretlen férj');
    INSERT INTO witnesses (owner_type, owner_id, witness_id) VALUES
      ('person', 'anna', 'neighbour'), ('family', 'alone', 'neighbour'), ('family', 'marriage', 'neighbour');
    INSERT INTO godparents (person_id, godparent_id) VALUES ('anna', 'neighbour'), ('child', 'anna');
    INSERT INTO fact_participants (person_id, fact_tag, participant_id, role) VALUES
      ('anna', 'BIRT', 'neighbour', 'bába'), ('child', 'CHR', 'anna', 'tanú');
    INSERT INTO aliases (id, person_id, surname, kind) VALUES ('a1', 'anna', 'Nagy', 'maiden');
    INSERT INTO occupations (id, person_id, title) VALUES ('o1', 'anna', 'varrónő');
    INSERT INTO attributes (id, person_id, key, value) VALUES ('t1', 'anna', 'magasság', '160 cm');
    INSERT INTO events (id, owner_type, owner_id, type) VALUES
      ('e1', 'person', 'anna', 'residence'), ('e2', 'person', 'child', 'military');
    INSERT INTO event_participants (event_id, person_id, role) VALUES ('e1', 'neighbour', 'szomszéd'), ('e2', 'anna', NULL);
    INSERT INTO documents (id, title, file_path, created_at) VALUES ('d1', 'Anyakönyv', 'd1.jpg', ${at});
    INSERT INTO person_documents (person_id, document_id, event_tag) VALUES ('anna', 'd1', 'BIRT');
    INSERT INTO photo_regions (id, document_id, person_id, x, y, w, h, created_at) VALUES ('r1', 'd1', 'anna', 0.1, 0.1, 0.2, 0.2, ${at});
    INSERT INTO sources (id, title) VALUES ('s1', 'Anyakönyv');
    INSERT INTO citations (id, source_id, owner_type, owner_id, event_tag) VALUES ('c1', 's1', 'person', 'anna', 'BIRT');
    INSERT INTO research_logs (id, person_id, date, created_at) VALUES ('l1', 'anna', '2020', ${at});
    INSERT INTO todos (id, title, created_at, updated_at) VALUES ('todo', 'Kikérni', ${at}, ${at});
    INSERT INTO todo_people (todo_id, person_id) VALUES ('todo', 'anna');
  `)
})

describe('undoing the deletion of a person', () => {
  it('brings back everything that went with them', () => {
    const before = everything()
    const snapshot = People.remove('anna')!
    expect(People.get('anna')).toBeNull()
    expect(db.prepare("SELECT 1 FROM occupations WHERE person_id = 'anna'").get()).toBeUndefined()
    // Nobody is left in it, so the family goes, too.
    expect(db.prepare("SELECT 1 FROM families WHERE id = 'alone'").get()).toBeUndefined()

    // It travels to the window and back in between.
    People.restore(structuredClone(snapshot))
    expect(everything()).toEqual(before)
  })

  it('brings back the rest when somebody they were connected with is gone since', () => {
    const snapshot = People.remove('anna')!
    People.remove('neighbour')
    People.restore(snapshot)
    expect(People.get('anna')).not.toBeNull()
    expect(db.prepare("SELECT title FROM occupations WHERE person_id = 'anna'").get()).toEqual({ title: 'varrónő' })
    expect(db.prepare("SELECT 1 FROM godparents WHERE person_id = 'anna'").get()).toBeUndefined()
  })
})

describe('deleting the partner of somebody', () => {
  const familiesOf = (id: string): string[] =>
    Families.list().flatMap((f) => (f.husbandId === id || f.wifeId === id ? [f.id] : []))

  it('leaves no nameless partner behind where nothing else is known', () => {
    db.exec("INSERT INTO families (id, husband_id, wife_id) VALUES ('bare', 'neighbour', 'anna')")
    const before = everything()
    const snapshot = People.remove('anna')!
    expect(familiesOf('neighbour')).toEqual([])
    People.restore(structuredClone(snapshot))
    expect(everything()).toEqual(before)
  })

  it('keeps what is known about the marriage', () => {
    db.exec(`
      INSERT INTO families (id, husband_id, wife_id, marriage_order) VALUES ('second', 'neighbour', 'anna', 2);
      INSERT INTO families (id, husband_id, wife_id) VALUES ('witnessed', 'neighbour', 'anna'), ('told', 'neighbour', 'anna');
      INSERT INTO witnesses (owner_type, owner_id, witness_id) VALUES ('family', 'witnessed', 'father');
      INSERT INTO events (id, owner_type, owner_id, type) VALUES ('e9', 'family', 'told', 'banns');
    `)
    People.remove('anna')
    expect(familiesOf('neighbour')).toEqual(['second', 'witnessed', 'told'])
    expect(familiesOf('husband')).toEqual(['marriage'])
  })
})

describe('undoing the deletion of a marriage', () => {
  it('brings back the couple, the children and all that was told about them', () => {
    db.exec(`
      UPDATE family_children SET mother_relation = 'step' WHERE family_id = 'marriage';
      INSERT INTO events (id, owner_type, owner_id, type) VALUES ('e9', 'family', 'marriage', 'banns');
      INSERT INTO event_participants (event_id, person_id, role) VALUES ('e9', 'neighbour', 'tanú');
      INSERT INTO citations (id, source_id, owner_type, owner_id) VALUES ('c9', 's1', 'family', 'marriage');
      INSERT INTO notes (id, text) VALUES ('n9', 'Jegyzet');
      INSERT INTO note_links (note_id, owner_type, owner_id) VALUES ('n9', 'family', 'marriage');
    `)
    const before = everything()
    const rows = Families.remove('marriage')
    const after = everything()
    expect(after.people).toEqual(before.people)
    expect(Object.entries(after).flatMap(([table, all]) => (JSON.stringify(all).includes('"marriage"') ? [table] : []))).toEqual([])
    expect(after.event_participants).toHaveLength(before.event_participants.length - 1)
    Families.restore(structuredClone(rows))
    expect(everything()).toEqual(before)
  })
})

describe('undoing the deletion of a document', () => {
  it('brings back whose it is, what it proves, and who is marked on it', () => {
    const before = everything()
    const snapshot = Documents.remove('d1')!
    expect(db.prepare('SELECT 1 FROM photo_regions').get()).toBeUndefined()
    Documents.restore(structuredClone(snapshot))
    expect(everything()).toEqual(before)
  })
})

describe('merging two people', () => {
  /** Anna is in the tree twice, with the same husband and partly the same things about her. */
  beforeEach(() => {
    const at = "'2020-01-01T00:00:00.000Z'"
    db.exec(`
      INSERT INTO people (id, given_name, surname, sex, birth_place, created_at, updated_at) VALUES ('again', 'Anna', 'Kiss', 'F', 'Eger', ${at}, ${at});
      UPDATE people SET given_name = 'Anna', call_name = 'Panni', birth_place = 'Pest', fs_id = 'KWZ1-ABC', is_private = 1, verified = 1 WHERE id = 'anna';
      INSERT INTO people (id, given_name, surname, sex, created_at, updated_at) VALUES ('second child', 'Pál', 'Kis', 'M', ${at}, ${at});
      INSERT INTO families (id, husband_id, wife_id, marriage_date, notes) VALUES ('marriage again', 'husband', 'again', '1890', 'az egri plébánián');
      INSERT INTO family_children (family_id, child_id) VALUES ('marriage again', 'second child');
      INSERT INTO witnesses (owner_type, owner_id, witness_id) VALUES ('family', 'marriage again', 'father'), ('person', 'again', 'anna');
      INSERT INTO events (id, owner_type, owner_id, type) VALUES ('e3', 'person', 'again', 'residence'), ('e4', 'family', 'marriage again', 'banns');
      INSERT INTO event_participants (event_id, person_id) VALUES ('e3', 'child'), ('e3', 'anna');
      INSERT INTO godparents (person_id, godparent_id) VALUES ('again', 'neighbour');
      INSERT INTO todo_people (todo_id, person_id) VALUES ('todo', 'again');
      INSERT INTO person_documents (person_id, document_id) VALUES ('again', 'd1');
      INSERT INTO notes (id, text) VALUES ('n1', 'Jegyzet');
      INSERT INTO note_links (note_id, owner_type, owner_id) VALUES ('n1', 'person', 'anna'), ('n1', 'person', 'again');
      INSERT INTO board_nodes (id, kind, ref_id) VALUES ('card', 'person', 'anna');
    `)
    AppSettings.set('default_root_person_id', 'anna')
  })

  const mentioned = (id: string): string[] =>
    Object.entries(everything()).flatMap(([table, rows]) =>
      rows.some((row) => Object.values(row).includes(id)) ? [table] : []
    )

  it('brings along everything that is about either of them', () => {
    const about = mentioned('anna')
    mergePeople('again', 'anna', { birthPlace: 'Eger' })
    expect(mentioned('anna')).toEqual([])
    expect(mentioned('again')).toEqual(expect.arrayContaining(about))

    expect(People.get('again')).toMatchObject({
      callName: 'Panni',
      birthPlace: 'Eger',
      fsId: 'KWZ1-ABC',
      isPrivate: true,
      verified: false
    })
    expect(AppSettings.get('default_root_person_id')).toBe('again')
    // Their marriage to the same man is there once, with what is known of either.
    const families = db.prepare("SELECT * FROM families WHERE husband_id = 'husband'").all()
    expect(families).toMatchObject([{ wife_id: 'again', marriage_date: '1890', notes: 'az egri plébánián' }])
    const ofFamily = (sql: string): unknown[] => db.prepare(sql).all(families[0].id).map((row) => Object.values(row)[0])
    expect(ofFamily('SELECT child_id FROM family_children WHERE family_id = ? ORDER BY child_id')).toEqual(['child', 'second child'])
    expect(ofFamily('SELECT witness_id FROM witnesses WHERE owner_id = ? ORDER BY witness_id')).toEqual(['father', 'neighbour'])
    expect(ofFamily('SELECT type FROM events WHERE owner_id = ?')).toEqual(['banns'])
    // Nobody is their own witness or guest.
    expect(db.prepare("SELECT 1 FROM witnesses WHERE owner_id = 'again' AND witness_id = 'again'").get()).toBeUndefined()
    expect(db.prepare("SELECT person_id FROM event_participants WHERE event_id = 'e3'").all()).toEqual([{ person_id: 'child' }])
  })

  it('can be undone completely from the history', () => {
    const before = everything()
    const { auditSeq } = mergePeople('again', 'anna', { surname: 'Kis' })
    expect(everything()).not.toEqual(before)
    expect(Audit.revert(auditSeq)).toEqual({ ok: true })
    expect(everything()).toEqual(before)
    expect(Audit.revert(auditSeq)).toEqual({ ok: false, error: 'already-undone' })
  })

  it('leaves alone what was added or deleted since', () => {
    const { auditSeq } = mergePeople('again', 'anna', {})
    db.exec(`
      INSERT INTO occupations (id, person_id, title) VALUES ('o2', 'again', 'bába');
      INSERT INTO godparents (person_id, godparent_id) VALUES ('again', 'father');
      UPDATE events SET place = 'Eger' WHERE id = 'e3';
      DELETE FROM attributes WHERE id = 't1';
    `)
    People.remove('neighbour')
    expect(Audit.revert(auditSeq)).toEqual({ ok: true })
    expect(db.prepare("SELECT title FROM occupations WHERE person_id = 'again'").all()).toEqual([{ title: 'bába' }])
    expect(db.prepare("SELECT title FROM occupations WHERE person_id = 'anna'").all()).toEqual([{ title: 'varrónő' }])
    expect(db.prepare("SELECT godparent_id FROM godparents WHERE person_id = 'again'").all()).toEqual([{ godparent_id: 'father' }])
    expect(db.prepare("SELECT place FROM events WHERE id = 'e3'").get()).toEqual({ place: 'Eger' })
    expect(db.prepare('SELECT 1 FROM attributes').get()).toBeUndefined()
  })

  it('still undoes a merge made by an earlier version', () => {
    const all = (sql: string): Row[] => db.prepare(sql).all() as Row[]
    const old = {
      survivorId: 'again',
      victimId: 'anna',
      affectedFamilyIds: ['marriage', 'alone', 'marriage again'],
      people: {
        survivor: all("SELECT * FROM people WHERE id = 'again'")[0],
        victim: all("SELECT * FROM people WHERE id = 'anna'")[0]
      },
      families: all("SELECT * FROM families WHERE id <> 'home'"),
      familyChildren: all('SELECT * FROM family_children'),
      personDocuments: all('SELECT * FROM person_documents'),
      citations: all("SELECT * FROM citations WHERE owner_type = 'person'"),
      noteLinks: all('SELECT * FROM note_links'),
      aliases: all('SELECT * FROM aliases'),
      occupations: all('SELECT * FROM occupations'),
      godparents: all('SELECT * FROM godparents'),
      events: all("SELECT * FROM events WHERE owner_type = 'person' AND owner_id IN ('anna', 'again')"),
      researchLogs: all('SELECT * FROM research_logs'),
      famousVerdicts: [],
      boardNodes: all('SELECT * FROM board_nodes'),
      defaultRoot: 'anna'
    }
    const known = ({ people, families, family_children, person_documents, note_links, aliases, occupations, godparents, research_logs, board_nodes, settings }: Record<string, Row[]>): unknown => ({
      people, families, family_children, person_documents, note_links, aliases, occupations, godparents, research_logs, board_nodes, settings
    })
    const before = known(everything())
    mergePeople('again', 'anna', {})
    undoMerge(JSON.parse(JSON.stringify(old)))
    expect(known(everything())).toEqual(before)
    expect(db.prepare("SELECT owner_id FROM events WHERE id = 'e1'").get()).toEqual({ owner_id: 'anna' })
    // It could not know of what belongs to a family: that stays where it is.
    expect(db.prepare("SELECT 1 FROM events WHERE id = 'e4'").get()).toBeDefined()
  })
})
