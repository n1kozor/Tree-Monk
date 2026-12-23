import { beforeEach, describe, expect, it, vi } from 'vitest'
import initSqlJs from 'sql.js'
import type { PersonInput } from '@shared/types'
import { WasmDatabase } from '../../../web/sqlite-adapter'
import { applyAuditSchema, Audit } from '../audit'
import { applyMigrations } from '../migrations'
import { SCHEMA_SQL } from '../schema'

let db: WasmDatabase
vi.mock('../connection', () => ({ getDb: () => db, mediaDir: () => '/media' }))

const { Families, People } = await import('../repo')

const person = (givenName: string, surname: string, more: Partial<PersonInput> = {}): string =>
  People.create({ givenName, surname, sex: 'U', ...more } as PersonInput).id

beforeEach(async () => {
  const SQL = await initSqlJs()
  db = new WasmDatabase(new SQL.Database())
  db.exec(SCHEMA_SQL)
  applyMigrations(db as unknown as Parameters<typeof applyMigrations>[0])
  applyAuditSchema(db as unknown as Parameters<typeof applyAuditSchema>[0])
  Audit.enable()
})

describe('the change history', () => {
  it('names whom an entry is about and what changed', () => {
    const janos = person('János', 'Kovács', { birthDate: '1850' })
    const anna = person('Anna', 'Nagy')
    const family = Families.create({ husbandId: janos, wifeId: anna, marriageDate: '1870' })
    Families.update(family.id, { marriageDate: '1871' })

    const [changed, married, , born] = Audit.query().entries
    expect(changed).toMatchObject({
      entity: 'family',
      action: 'update',
      personIds: [janos, anna],
      fields: [{ field: 'marriage_date', from: '1870', to: '1871' }]
    })
    expect(married.fields).toContainEqual({ field: 'marriage_date', from: null, to: '1870' })
    expect(born.name).toMatchObject({ givenName: 'János', surname: 'Kovács' })
    expect(born.fields).toContainEqual({ field: 'birth_date', from: null, to: '1850' })
    expect(born.fields.map((f) => f.field)).not.toContain('id')
  })

  it('does not log saving the same again', () => {
    const id = person('János', 'Kovács')
    People.update(id, { surname: 'Kovács' })
    expect(Audit.query().total).toBe(1)
  })

  it('finds names in either order, without accents, and what else is about them', () => {
    const janos = person('János', 'Kovács')
    person('János', 'Szabó')
    Families.create({ husbandId: janos })
    const found = Audit.query({ search: 'kovacs jan' })
    expect(found.total).toBe(2)
    expect(found.entries.map((e) => e.entity)).toEqual(['family', 'person'])
    expect(Audit.query({ search: 'jános', entity: 'person' }).total).toBe(2)
  })

  it('takes back a change, a new record and a deletion', () => {
    const id = person('János', 'Kovács')
    People.update(id, { surname: 'Szabó' })
    const [changed, made] = Audit.query().entries
    expect(Audit.revert(changed.seq)).toEqual({ ok: true })
    expect(People.get(id)?.surname).toBe('Kovács')
    expect(Audit.revert(made.seq)).toEqual({ ok: true })
    expect(People.get(id)).toBeNull()

    const other = person('Anna', 'Nagy', { birthDate: '1850' })
    People.remove(other)
    expect(Audit.revert(Audit.query().entries[0].seq)).toEqual({ ok: true })
    expect(People.get(other)).toMatchObject({ givenName: 'Anna', birthDate: '1850' })
  })

  it('goes on after the last entry of a page', () => {
    for (let i = 0; i < 5; i++) person(`P${i}`, 'Kovács')
    for (const search of [undefined, 'kovács']) {
      const first = Audit.query({ search, limit: 2 })
      const next = Audit.query({ search, limit: 3, beforeSeq: first.entries[1].seq })
      expect([first, next].map((p) => p.entries.map((e) => e.name?.givenName))).toEqual([['P4', 'P3'], ['P2', 'P1', 'P0']])
      expect([first.total, first.hasMore, next.hasMore]).toEqual([5, true, false])
    }
  })
})
