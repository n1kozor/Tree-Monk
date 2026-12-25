import { beforeEach, describe, expect, it, vi } from 'vitest'
import initSqlJs from 'sql.js'
import { WasmDatabase } from '../../../web/sqlite-adapter'
import { SCHEMA_SQL } from '../schema'

// The cleanup runs on whatever getDb() hands it: here an in-memory sql.js copy
// of the real schema (the same engine the browser build uses).
let db: WasmDatabase
vi.mock('../connection', () => ({ getDb: () => db }))

const {
  dismissValueGroup,
  dismissedValueGroups,
  listValues,
  mergeValues,
  skipValues,
  undoValueMerge,
  unskipValues,
  valueMergeHistory,
  valueSuggestions,
  valueSummary,
  valueUsage
} = await import('../valueNormalize')
const { hiddenIssues } = await import('../sanity')

const TS = '2020-01-01T00:00:00.000Z'
function person(id: string, f: Record<string, string | null> = {}): void {
  db.prepare(
    `INSERT INTO people (id, given_name, surname, sex, religion, occupation, birth_place, death_place, created_at, updated_at)
     VALUES (@id, @given, @surname, 'U', @religion, @occupation, @birth, @death, @ts, @ts)`
  ).run({
    id,
    given: f.given ?? 'X',
    surname: f.surname ?? 'Y',
    religion: f.religion ?? null,
    occupation: f.occupation ?? null,
    birth: f.birth ?? null,
    death: f.death ?? null,
    ts: TS
  })
}
const col = (table: string, column: string, id: string): unknown =>
  (db.prepare(`SELECT ${column} AS v FROM ${table} WHERE id = ?`).get(id) as { v: unknown } | undefined)?.v

beforeEach(async () => {
  const SQL = await initSqlJs()
  db = new WasmDatabase(new SQL.Database())
  db.exec(SCHEMA_SQL)
})

describe('value cleanup', () => {
  it('lists trimmed values with counts across every field of the kind', () => {
    person('a', { birth: 'Eger, Heves', death: 'Eger, Heves ' })
    person('b', { birth: 'Eger,Heves' })
    db.prepare(`INSERT INTO families (id, husband_id, wife_id, marriage_place) VALUES ('f1', 'a', 'b', 'Eger, Heves')`).run()
    expect(listValues('place')).toEqual([
      { value: 'Eger, Heves', count: 3 },
      { value: 'Eger,Heves', count: 1 }
    ])
  })

  it('suggests, merges as one batch, and undoes exactly what it changed', () => {
    person('a', { religion: 'r.k.' })
    person('b', { religion: 'Róm. kat.' })
    person('c', { religion: 'Római katolikus' })
    person('d', { religion: 'Református' })

    const groups = valueSuggestions('religion', 'hu')
    expect(groups).toHaveLength(1)
    expect(groups[0].suggested).toBe('Római katolikus')

    const res = mergeValues('religion', ['r.k.', 'Róm. kat.', 'Római katolikus'], 'Római katolikus')
    expect(res.changed).toBe(2)
    expect(res.id).toBeTruthy()
    expect(col('people', 'religion', 'a')).toBe('Római katolikus')
    expect(col('people', 'religion', 'b')).toBe('Római katolikus')
    expect(col('people', 'religion', 'd')).toBe('Református')
    expect(col('people', 'updated_at', 'a')).not.toBe(TS)
    expect(valueSuggestions('religion', 'hu')).toHaveLength(0)

    // An edit made after the merge survives the undo.
    db.prepare(`UPDATE people SET religion = 'Görögkatolikus' WHERE id = 'b'`).run()
    expect(undoValueMerge(res.id!)).toEqual({ restored: 1, skipped: 1 })
    expect(col('people', 'religion', 'a')).toBe('r.k.')
    expect(col('people', 'religion', 'b')).toBe('Görögkatolikus')

    const hist = valueMergeHistory()
    expect(hist).toHaveLength(1)
    expect(hist[0]).toMatchObject({ kind: 'religion', target: 'Római katolikus', changed: 2, undone: true })
    expect(hist[0].sources).toEqual(['r.k.', 'Róm. kat.'])
    // A second undo is a no-op.
    expect(undoValueMerge(res.id!)).toEqual({ restored: 0, skipped: 0 })
  })

  it('rewrites occupations in the person field and the occupation list', () => {
    person('a', { occupation: 'földmíves' })
    person('b', { occupation: 'földműves' })
    db.prepare(`INSERT INTO occupations (id, person_id, title) VALUES ('o1', 'b', ' földmíves ')`).run()
    const res = mergeValues('occupation', ['földmíves'], 'földműves')
    expect(res.changed).toBe(2)
    expect(col('people', 'occupation', 'a')).toBe('földműves')
    expect(col('occupations', 'title', 'o1')).toBe('földműves')
    undoValueMerge(res.id!)
    // The exact old text comes back, padding included.
    expect(col('occupations', 'title', 'o1')).toBe(' földmíves ')
  })

  it('rewrites places everywhere and hands over the coordinates', () => {
    person('a', { birth: 'Budapest, Hungary' })
    person('b', { death: 'Budapest, Magyarország' })
    db.prepare(`INSERT INTO families (id, husband_id, wife_id, marriage_place) VALUES ('f1', 'a', 'b', 'Budapest, Hungary')`).run()
    db.prepare(
      `INSERT INTO events (id, owner_type, owner_id, type, place) VALUES ('e1', 'family', 'f1', 'EVEN', 'Budapest, Hungary')`
    ).run()
    db.prepare(`INSERT INTO places (name, lat, lon) VALUES ('Budapest, Hungary', 47.5, 19.04)`).run()

    const usage = valueUsage('place', ['Budapest, Hungary'])
    expect(usage.map((u) => `${u.personId}:${u.field}`).sort()).toEqual([
      'a:birthPlace',
      'a:eventPlace',
      'a:marriagePlace',
      'b:eventPlace',
      'b:marriagePlace'
    ])

    const res = mergeValues('place', ['Budapest, Hungary'], 'Budapest, Magyarország')
    expect(res.changed).toBe(3)
    expect(col('families', 'marriage_place', 'f1')).toBe('Budapest, Magyarország')
    expect(col('events', 'place', 'e1')).toBe('Budapest, Magyarország')
    const pin = db.prepare(`SELECT lat, lon FROM places WHERE name = ?`).get('Budapest, Magyarország') as
      | { lat: number; lon: number }
      | undefined
    expect(pin).toEqual({ lat: 47.5, lon: 19.04 })
  })

  it('refuses an empty target and ignores sources equal to it', () => {
    person('a', { religion: 'ref.' })
    expect(() => mergeValues('religion', ['ref.'], '  ')).toThrow()
    expect(mergeValues('religion', ['Református'], 'Református')).toEqual({ id: null, changed: 0 })
    expect(valueMergeHistory()).toHaveLength(0)
  })

  it('hides a suggestion; name kinds share the older hide keys', () => {
    person('a', { surname: 'Kovács' })
    person('b', { surname: 'Kovacs' })
    person('c', { occupation: 'Kovács' })
    person('d', { occupation: 'kovács' })
    const [g] = valueSuggestions('surname', 'hu')
    dismissValueGroup('surname', g.key)
    expect(valueSuggestions('surname', 'hu')).toHaveLength(0)
    expect(db.prepare('SELECT key FROM dismissed_issues').all()).toEqual([{ key: 'namevar|surname|kovacs' }])
    const [o] = valueSuggestions('occupation', 'hu')
    dismissValueGroup('occupation', o.key)
    expect(dismissedValueGroups().map((d) => `${d.kind}:${d.variants.sort().join('/')}`)).toEqual([
      'surname:Kovacs/Kovács',
      'occupation:Kovács/kovács'
    ])
  })
  it('leaves a skipped group alone until one of its spellings is used once more', () => {
    person('a', { birth: 'Csány, Heves' })
    person('b', { birth: 'csány, heves' })
    const [g] = valueSuggestions('place', 'hu')
    skipValues('place', g.variants.map((v) => v.value))
    expect(valueSummary('hu').place).toBe(0)
    expect(valueSuggestions('place', 'hu')).toEqual([{ ...g, skipped: true }])
    // It is neither an anomaly nor a hidden group.
    expect(hiddenIssues()).toEqual({ anomalies: [], nameGroups: [], merges: [] })

    // Somebody who has nothing to do with it changes nothing …
    person('c', { birth: 'Eger, Heves' })
    expect(valueSummary('hu').place).toBe(0)
    // … but a new ancestor with one of these spellings does, and so does another spelling.
    person('d', { birth: 'csány, heves' })
    expect(valueSummary('hu').place).toBe(1)
    skipValues('place', g.variants.map((v) => v.value))
    expect(valueSummary('hu').place).toBe(0)
    expect(db.prepare('SELECT key FROM dismissed_issues').all()).toHaveLength(1)
    person('e', { birth: 'CSÁNY, HEVES' })
    expect(valueSummary('hu').place).toBe(1)

    unskipValues('place')
    expect(db.prepare('SELECT key FROM dismissed_issues').all()).toHaveLength(0)
  })

  it('can leave out a part of a group when the rest is unified', () => {
    person('a', { birth: 'Csány, Heves' })
    person('b', { birth: 'csány, heves' })
    person('c', { birth: 'CSÁNY, HEVES' })
    mergeValues('place', ['CSÁNY, HEVES'], 'Csány, Heves')
    skipValues('place', ['Csány, Heves', 'csány, heves'])
    expect(valueSummary('hu').place).toBe(0)
  })
})
