import { beforeEach, describe, expect, it, vi } from 'vitest'
import initSqlJs from 'sql.js'
import { WasmDatabase } from '../../../web/sqlite-adapter'
import { SCHEMA_SQL } from '../schema'
import { applyMigrations } from '../migrations'
import { applyAuditSchema } from '../audit'

// Voice-note rows on an in-memory sql.js copy of the real schema (the engine
// the browser build uses; the repo code is identical on better-sqlite3).
let db: WasmDatabase
vi.mock('../connection', () => ({ getDb: () => db, mediaDir: () => '/media' }))

const { VoiceNotes } = await import('../voiceNotes')
const { mergePeople, undoMerge } = await import('../duplicates')
const { People } = await import('../repo')
const { removeEmptyPeople, removeNamelessStubs } = await import('../admin')

const TS = '2020-01-01T00:00:00.000Z'
function person(id: string, given: string, surname = 'Kovács'): void {
  db.prepare(
    `INSERT INTO people (id, given_name, surname, sex, created_at, updated_at)
     VALUES (?, ?, ?, 'U', ?, ?)`
  ).run(id, given, surname, TS, TS)
}
const note = (id: string, personId: string, title = ''): void => {
  VoiceNotes.create({ id, personId, title, filePath: `/media/voice/${id}.webm`, mimeType: 'audio/webm', durationMs: 1234.6 })
}

beforeEach(async () => {
  const SQL = await initSqlJs()
  db = new WasmDatabase(new SQL.Database())
  db.exec(SCHEMA_SQL)
  // Migrations + the audit log (a merge records its undo snapshot there).
  applyMigrations(db as unknown as Parameters<typeof applyMigrations>[0])
  applyAuditSchema(db as unknown as Parameters<typeof applyAuditSchema>[0])
  db.exec('PRAGMA foreign_keys = ON')
})

describe('VoiceNotes repository', () => {
  it('creates, lists newest first, updates and removes', () => {
    person('p1', 'Anna')
    note('a', 'p1', '  Nagymama mesél  ')
    // A later note — same second is fine, created_at differs by insertion time.
    db.prepare("UPDATE voice_notes SET created_at = '2019-01-01T00:00:00.000Z' WHERE id = 'a'").run()
    note('b', 'p1')

    const list = VoiceNotes.forPerson('p1')
    expect(list.map((n) => n.id)).toEqual(['b', 'a'])
    expect(list[1].title).toBe('Nagymama mesél') // trimmed
    expect(list[1].durationMs).toBe(1235) // rounded

    const up = VoiceNotes.update('a', { title: '  Nagyapa a háborúról ' })
    expect(up?.title).toBe('Nagyapa a háborúról') // trimmed
    expect(up?.durationMs).toBe(1235) // untouched fields stay
    expect(VoiceNotes.update('a', {})?.title).toBe('Nagyapa a háborúról') // no title given → kept

    expect(VoiceNotes.remove('a')).toBe('/media/voice/a.webm')
    expect(VoiceNotes.forPerson('p1').map((n) => n.id)).toEqual(['b'])
    expect(VoiceNotes.update('missing', { title: 'x' })).toBeNull()
  })

  it('keeps working on a table from a test build that still had transcript columns', () => {
    db.exec('DROP TABLE voice_notes')
    db.exec(`CREATE TABLE voice_notes (
      id TEXT PRIMARY KEY, person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      title TEXT NOT NULL DEFAULT '', file_path TEXT NOT NULL, mime_type TEXT NOT NULL DEFAULT 'audio/webm',
      duration_ms INTEGER NOT NULL DEFAULT 0, transcript TEXT, transcript_model TEXT,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`)
    person('p1', 'Anna')
    note('a', 'p1')
    expect(VoiceNotes.update('a', { title: 'Mese' })?.title).toBe('Mese')
    expect(Object.keys(VoiceNotes.get('a') ?? {})).not.toContain('transcript')
  })

  it('keeps a deleted person’s notes in the snapshot, and undo brings them back', () => {
    person('p1', 'Iván', 'Ivanov')
    person('p2', 'Béla')
    db.prepare(
      `UPDATE people SET patronymic = 'Petrovics', call_name = 'Vanya', name_suffix = 'ifj.',
         fs_id = 'KWZ1-ABC', is_private = 1, birth_note = 'kórházban' WHERE id = 'p1'`
    ).run()
    note('a', 'p1', 'Mese')
    note('b', 'p2')
    const before = VoiceNotes.get('a')

    const snap = People.remove('p1')!
    expect(VoiceNotes.get('a')).toBeNull() // the row cascaded with the person
    expect(VoiceNotes.get('b')).not.toBeNull()
    expect(snap.voiceNotes).toEqual([{ ...before, filePath: '/media/voice/a.webm' }])

    People.restore(snap)
    expect(VoiceNotes.get('a')).toEqual(before) // same id, title, timestamps
    const p = People.get('p1')!
    expect([p.patronymic, p.callName, p.nameSuffix, p.fsId, p.isPrivate, p.birthNote]).toEqual([
      'Petrovics',
      'Vanya',
      'ifj.',
      'KWZ1-ABC',
      true,
      'kórházban'
    ])

    // Audio that could not be put back: the person returns without the note.
    People.restore({ ...People.remove('p1')!, voiceNotes: [] })
    expect(People.get('p1')).not.toBeNull()
    expect(VoiceNotes.forPerson('p1')).toEqual([])
  })

  it('the empty-people cleanups keep a nameless person with a recording or a patronymic', () => {
    for (const id of ['empty', 'rec', 'pat']) person(id, '', '')
    note('a', 'rec')
    db.prepare("UPDATE people SET patronymic = 'Petrovics' WHERE id = 'pat'").run()

    expect(removeNamelessStubs()).toBe(1)
    person('empty', '', '')
    expect(removeEmptyPeople()).toBe(1)
    expect(People.get('empty')).toBeNull()
    expect(People.get('rec')).not.toBeNull()
    expect(People.get('pat')).not.toBeNull()
    expect(VoiceNotes.get('a')).not.toBeNull()
  })

  it('moves a merged person’s notes to the survivor, and undo puts them back', () => {
    person('s', 'Anna')
    person('v', 'Anna')
    note('a', 's')
    note('b', 'v')

    mergePeople('s', 'v', {})
    expect(VoiceNotes.forPerson('s').map((n) => n.id).sort()).toEqual(['a', 'b'])

    const row = db
      .prepare("SELECT before FROM audit_log WHERE entity = 'merge' ORDER BY rowid DESC LIMIT 1")
      .get() as { before: string }
    undoMerge(JSON.parse(row.before))
    expect(VoiceNotes.forPerson('s').map((n) => n.id)).toEqual(['a'])
    expect(VoiceNotes.forPerson('v').map((n) => n.id)).toEqual(['b'])
  })
})
