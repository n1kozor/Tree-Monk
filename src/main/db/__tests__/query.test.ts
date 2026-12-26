import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Occupation, Person, QueryField, QueryOperator } from '@shared/types'
import { withField } from '@shared/queryRules'

const store = vi.hoisted(() => ({ people: [] as Person[], occupations: [] as Occupation[] }))
vi.mock('../repo', () => ({
  People: { list: () => store.people },
  Occupations: { all: () => store.occupations },
  AppSettings: { get: () => null, set: () => undefined }
}))
const { runPersonQuery } = await import('../query')

const person = (id: string, facts: Partial<Person>): Person =>
  ({ id, givenName: '', surname: '', patronymic: null, sex: 'U', birthDate: null, birthPlace: null, deathDate: null, deathPlace: null, ...facts }) as Person

const ask = (field: QueryField, operator: QueryOperator, value = ''): string =>
  runPersonQuery({ combinator: 'AND', rules: [{ field, operator, value }] })
    .map((p) => p.id)
    .join('')

describe('runPersonQuery', () => {
  beforeEach(() => {
    store.people = [
      person('a', { surname: 'Kovács', sex: 'M', birthDate: '1820-05-02', birthPlace: 'Győr' }),
      person('b', { surname: 'KOVACS', sex: 'F', birthDate: 'BET 1830 AND 1840' }),
      person('c', { surname: 'Szabó', sex: 'F', deathDate: '1901', birthPlace: 'Pécs' })
    ]
    store.occupations = [
      { id: '1', personId: 'a', title: 'kovács' },
      { id: '2', personId: 'a', title: 'bíró' }
    ] as Occupation[]
  })

  it('finds parts of a value without the right accents', () => {
    expect(ask('surname', 'contains', 'kovacs')).toBe('ab')
    expect(ask('surname', 'startsWith', 'Kovács')).toBe('ab')
    expect(ask('birthPlace', 'contains', 'gyor')).toBe('a')
  })

  it('tells spellings apart when asked for equality', () => {
    expect(ask('surname', 'equals', 'kovács')).toBe('a')
    expect(ask('surname', 'notEquals', 'kovács')).toBe('bc')
  })

  it('compares years, whatever the date looks like', () => {
    expect(ask('birthYear', 'lt', '1835')).toBe('ab')
    expect(ask('birthYear', 'gt', '1820')).toBe('b')
    expect(ask('birthYear', 'isEmpty')).toBe('c')
    expect(ask('deathYear', 'equals', '1901')).toBe('c')
  })

  it('knows that what is missing contains nothing, but not whether it differs', () => {
    expect(ask('birthPlace', 'notContains', 'Pécs')).toBe('ab')
    expect(ask('birthPlace', 'notEquals', 'Pécs')).toBe('a')
  })

  it('tells who is not linked to FamilySearch', () => {
    store.people[1].fsId = 'LZ1B-2CD'
    expect(ask('fsId', 'isEmpty')).toBe('ac')
    expect(ask('fsId', 'contains', 'lz1b')).toBe('b')
  })

  it('looks at every occupation of a person', () => {
    expect(ask('occupation', 'contains', 'biro')).toBe('a')
    expect(ask('occupation', 'isEmpty')).toBe('bc')
  })

  it('leaves half-written rules out and joins the others', () => {
    const rules = [
      { field: 'sex' as const, operator: 'equals' as const, value: 'F' },
      { field: 'surname' as const, operator: 'contains' as const, value: 'szab' },
      { field: 'birthPlace' as const, operator: 'contains' as const, value: ' ' }
    ]
    expect(runPersonQuery({ combinator: 'AND', rules }).map((p) => p.id)).toEqual(['c'])
    expect(runPersonQuery({ combinator: 'OR', rules }).map((p) => p.id)).toEqual(['b', 'c'])
    expect(runPersonQuery({ combinator: 'AND', rules: rules.slice(2) })).toEqual([])
  })
})

describe('withField', () => {
  it('keeps what still makes sense', () => {
    const rule = { field: 'birthPlace' as const, operator: 'startsWith' as const, value: 'Győr' }
    expect(withField(rule, 'deathPlace')).toEqual({ ...rule, field: 'deathPlace' })
    expect(withField(rule, 'birthYear')).toEqual({ field: 'birthYear', operator: 'lt', value: '' })
    expect(withField(rule, 'sex')).toEqual({ field: 'sex', operator: 'equals', value: 'M' })
  })
})
