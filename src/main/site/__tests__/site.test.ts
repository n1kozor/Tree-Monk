import { beforeEach, describe, expect, it, vi } from 'vitest'
import initSqlJs from 'sql.js'
import { WasmDatabase } from '../../../web/sqlite-adapter'
import { applyMigrations } from '../../db/migrations'
import { SCHEMA_SQL } from '../../db/schema'

// The exported pages on an in-memory copy of the real schema.
let db: WasmDatabase
vi.mock('../../db/connection', () => ({ getDb: () => db, mediaDir: () => '/media' }))

const { AppSettings, Events, Families, Occupations, People } = await import('../../db/repo')
const { registerHtml } = await import('../register')
const { byLetter, readTree } = await import('../tree')
const { websiteHtml } = await import('../website')

type Added = Partial<Parameters<typeof People.create>[0]>
const person = (surname: string, givenName: string, more: Added = {}): string =>
  People.create({ surname, givenName, sex: 'U', ...more }).id

beforeEach(async () => {
  const SQL = await initSqlJs()
  db = new WasmDatabase(new SQL.Database())
  db.exec(SCHEMA_SQL)
  applyMigrations(db as unknown as Parameters<typeof applyMigrations>[0])
})

describe('byLetter', () => {
  const letters = (language: string): Record<string, string[]> =>
    Object.fromEntries(byLetter(readTree(language)).map(({ letter, people }) => [letter, people.map((p) => p.surname)]))

  it('keeps the letters of the Hungarian alphabet that are two signs', () => {
    for (const name of ['Szabó', 'Sipos', 'Csáki', 'Czakó', 'Ádám', 'Antal', 'Ördög', 'Orosz']) person(name, 'Anna')
    expect(letters('hu')).toEqual({
      A: ['Ádám', 'Antal'],
      C: ['Czakó'],
      Cs: ['Csáki'],
      O: ['Orosz'],
      Ö: ['Ördög'],
      S: ['Sipos'],
      Sz: ['Szabó']
    })
  })

  it('has no such letters elsewhere, and a place for people without a surname', () => {
    person('Szabó', 'Anna')
    person('Sipos', 'Anna')
    person('', 'Zita')
    expect(letters('en')).toEqual({ Z: [''], S: ['Sipos', 'Szabó'] })
  })
})

describe('the exported pages', () => {
  /** A couple, their two children, and a confidential brother of the wife. */
  const family = (): Record<'father' | 'mother' | 'son' | 'secret' | 'stranger', string> => {
    const father = person('Kocsis', 'Ádám', { sex: 'M', birthDate: '1870', birthPlace: 'Kál' })
    const mother = person('Rácz', 'Borbála', { sex: 'F', birthDate: '1875' })
    const son = person('Kocsis', 'Imre', { sex: 'M', birthDate: '1901-04-02' })
    const secret = person('Titkos', 'Tivadar', {
      sex: 'M',
      birthDate: '1903-07-19',
      birthPlace: 'Rejtekfalva',
      notes: 'senki se tudja',
      isPrivate: true
    })
    const stranger = person('Messzi', 'Mór', { birthPlace: 'Távolháza' })
    Families.create({ husbandId: father, wifeId: mother, childIds: [son, secret] })
    Occupations.create(secret, { title: 'kémfőnök', startDate: null, endDate: null })
    Events.create('person', secret, { type: 'residence', date: '1931', place: 'Bujdosóvár' })
    AppSettings.set('default_root_person_id', son)
    return { father, mother, son, secret, stranger }
  }
  const pages = [
    ['website', websiteHtml],
    ['index', registerHtml]
  ] as const

  it.each(pages)('say nothing about a confidential person (%s)', (_, html) => {
    const { secret } = family()
    const page = html('hu')
    expect(page).toContain('Kocsis Imre')
    for (const word of ['Titkos', 'Tivadar', '1903', 'Rejtekfalva', 'senki se', 'kémfőnök', 'Bujdosóvár', secret]) {
      expect(page).not.toContain(word)
    }
  })

  it('tells that there is a confidential child, without a link', () => {
    family()
    expect(websiteHtml('hu')).toContain('<small>Bizalmas személy</small>')
  })

  it.each(pages)('hold only the people who were chosen (%s)', (_, html) => {
    const { father, son } = family()
    expect(html('hu')).toContain('Messzi Mór')
    const page = html('hu', [father, son])
    expect(page).toContain('Kocsis Ádám')
    expect(page).not.toContain('Messzi')
    expect(page).not.toContain('Távolháza')
    expect(page).not.toContain('Borbála')
  })

  it.each(pages)('are empty when nobody was chosen (%s)', (_, html) => {
    family()
    expect(html('hu', [])).not.toContain('Kocsis')
  })

  it.each(pages)('do not run what was typed into a name (%s)', (_, html) => {
    person('<img src=x onerror=alert(1)>', 'A & B', { birthPlace: '"Kál"' })
    const page = html('en')
    expect(page).not.toContain('<img')
    expect(page).toContain('A &amp; B')
  })
})
