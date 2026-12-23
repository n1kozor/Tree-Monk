import { beforeEach, describe, expect, it, vi } from 'vitest'
import initSqlJs from 'sql.js'
import { WasmDatabase } from '../../../web/sqlite-adapter'
import { applyMigrations } from '../../db/migrations'
import { SCHEMA_SQL } from '../../db/schema'

let db: WasmDatabase
vi.mock('../../db/connection', () => ({ getDb: () => db, mediaDir: () => '/media' }))

const { Families, People } = await import('../../db/repo')
const { closeFamily } = await import('@shared/closeFamily')
const { importGedcomText } = await import('../import')

const person = (id: string, name: string, ...more: string[]): string =>
  [`0 @${id}@ INDI`, `1 NAME ${name} //`, ...more].join('\n')
const family = (id: string, ...more: string[]): string => [`0 @${id}@ FAM`, ...more].join('\n')
const file = (...records: string[]): string => ['0 HEAD', '1 CHAR UTF-8', ...records, '0 TRLR'].join('\n')

/** The names of a man's partners in order, each with the children. */
function marriagesOf(name: string): string[] {
  const people = new Map(People.list().map((p) => [p.id, p]))
  const nameOf = (id: string | null): string => (id ? people.get(id)!.givenName : '?')
  const [me] = [...people.values()].filter((p) => p.givenName === name)
  return closeFamily(me.id, Families.list(), people).unions.map((f) =>
    [nameOf(f.husbandId === me.id ? f.wifeId : f.husbandId), ...f.childIds.map(nameOf)].join(' ')
  )
}

beforeEach(async () => {
  const SQL = await initSqlJs()
  db = new WasmDatabase(new SQL.Database())
  db.exec(SCHEMA_SQL)
  applyMigrations(db as unknown as Parameters<typeof applyMigrations>[0])
  db.exec('PRAGMA foreign_keys = ON')
})

describe('the marriages of a GEDCOM file', () => {
  it('come in the order the person lists them', () => {
    importGedcomText(
      file(
        person('I1', 'Peter', '1 SEX M', '1 FAMS @F3@', '1 FAMS @F1@', '1 FAMS @F2@'),
        person('I2', 'Anna', '1 BIRT', '2 DATE 1930'),
        person('I3', 'Eva', '1 BIRT', '2 DATE 1910'),
        person('I4', 'Maria'),
        family('F1', '1 HUSB @I1@', '1 WIFE @I2@'),
        family('F2', '1 HUSB @I1@', '1 WIFE @I3@'),
        family('F3', '1 HUSB @I1@', '1 WIFE @I4@')
      )
    )
    expect(marriagesOf('Peter')).toEqual(['Maria', 'Anna', 'Eva'])
  })

  it('are all there when two people contradict each other', () => {
    importGedcomText(
      file(
        person('I1', 'Peter', '1 SEX M', '1 FAMS @F1@', '1 FAMS @F2@'),
        person('I2', 'Anna', '1 SEX F', '1 FAMS @F2@', '1 FAMS @F1@'),
        family('F1', '1 HUSB @I1@'),
        family('F2', '1 WIFE @I2@'),
        family('F2', '1 HUSB @I1@')
      )
    )
    expect(Families.list()).toHaveLength(2)
    expect(Families.findByGedcomId('@F2@')).toMatchObject({ husbandId: expect.any(String), wifeId: expect.any(String) })
  })

  it('stay apart when two partners are unknown, also the second time the file is imported', () => {
    const text = file(
      person('I1', 'Peter', '1 SEX M', '1 FAMS @F1@', '1 FAMS @F2@', '1 FAMS @F3@'),
      person('I2', 'Pal'),
      person('I3', 'Judit'),
      family('F1', '1 HUSB @I1@', '1 CHIL @I2@'),
      family('F2', '1 HUSB @I1@', '1 CHIL @I3@'),
      family('F3', '1 HUSB @I1@')
    )
    importGedcomText(text)
    expect(marriagesOf('Peter')).toEqual(['? Pal', '? Judit', '?'])
    importGedcomText(text)
    expect(marriagesOf('Peter')).toEqual(['? Pal', '? Judit', '?'])
  })

  it('take no child twice where an earlier import made one marriage of them', () => {
    const people = [person('I1', 'Peter', '1 SEX M'), person('I2', 'Pal'), person('I3', 'Judit')]
    importGedcomText(file(...people, family('F1', '1 HUSB @I1@', '1 CHIL @I2@', '1 CHIL @I3@')))
    importGedcomText(
      file(...people, family('F1', '1 HUSB @I1@', '1 CHIL @I2@'), family('F2', '1 HUSB @I1@', '1 CHIL @I3@'))
    )
    expect(marriagesOf('Peter')).toEqual(['? Pal Judit'])
  })

  it('find each other again under other numbers', () => {
    const text = (first: string, second: string): string =>
      file(
        person('I1', 'Peter', '1 SEX M'),
        person('I2', 'Pal'),
        person('I3', 'Judit'),
        family(first, '1 HUSB @I1@', '1 CHIL @I2@'),
        family(second, '1 HUSB @I1@', '1 CHIL @I3@', '1 MARR', '2 DATE 1960')
      )
    importGedcomText(text('F1', 'F2'))
    importGedcomText(text('F11', 'F12'))
    expect(marriagesOf('Peter')).toEqual(['? Judit', '? Pal'])
  })
})
