import { describe, expect, it } from 'vitest'
import type { Person } from '@shared/types'
import { filterPeople, NO_FILTER, searchPeople, sortPeople } from '@/lib/peopleFilter'

const person = (id: string, p: Partial<Person> = {}): Person =>
  ({
    id,
    givenName: id,
    surname: '',
    sex: 'U',
    birthDate: null,
    birthPlace: null,
    deathDate: null,
    deathPlace: null,
    deceased: false,
    christeningDate: null,
    verified: false,
    profilePhotoId: null,
    ...p
  }) as Person

const NOBODY: ReadonlySet<string> = new Set()
const ids = (people: readonly Person[]): string[] => people.map((p) => p.id)

describe('filterPeople', () => {
  it('lets everyone through without a filter', () => {
    const people = [person('a'), person('b')]
    expect(filterPeople(people, NO_FILTER, NOBODY)).toEqual(people)
  })

  it('takes the christening for the birth where only that is known', () => {
    const people = [
      person('born', { birthDate: '1850-03-01' }),
      person('christened', { christeningDate: '1851-01-02' }),
      person('later', { birthDate: '1900' }),
      person('unknown')
    ]
    expect(ids(filterPeople(people, { ...NO_FILTER, from: '1840', to: '1860' }, NOBODY))).toEqual(['born', 'christened'])
    expect(ids(filterPeople(people, { ...NO_FILTER, from: '1851' }, NOBODY))).toEqual(['christened', 'later'])
    expect(ids(filterPeople(people, { ...NO_FILTER, to: '1850' }, NOBODY))).toEqual(['born'])
  })

  it('finds a place without its accents, at birth or at death', () => {
    const people = [
      person('b', { birthPlace: 'Győr, Magyarország' }),
      person('d', { deathPlace: 'Győrszemere' }),
      person('x', { birthPlace: 'Pécs' })
    ]
    expect(ids(filterPeople(people, { ...NO_FILTER, place: 'gyor' }, NOBODY))).toEqual(['b', 'd'])
  })

  it('asks for a death only from the dead', () => {
    const people = [person('alive'), person('dead', { deceased: true }), person('dated', { deathDate: '1900' })]
    expect(ids(filterPeople(people, { ...NO_FILTER, missing: ['deathDate'] }, NOBODY))).toEqual(['dead'])
    expect(ids(filterPeople(people, { ...NO_FILTER, missing: ['deathPlace'] }, NOBODY))).toEqual(['dead', 'dated'])
  })

  it('wants every chosen gap at once', () => {
    const people = [person('a', { birthDate: '1850' }), person('b'), person('c')]
    expect(ids(filterPeople(people, { ...NO_FILTER, missing: ['birthDate', 'parents'] }, new Set(['c'])))).toEqual(['b'])
  })
})

describe('sortPeople', () => {
  it('puts accented names where the language does', () => {
    const people = [person('Zoltán'), person('Ödön'), person('Olga'), person('Pál')]
    expect(ids(sortPeople(people, 'name', 'hu'))).toEqual(['Olga', 'Ödön', 'Pál', 'Zoltán'])
  })

  it('keeps those without a year at the end, whichever way it sorts', () => {
    const people = [person('none'), person('young', { birthDate: '1900' }), person('old', { birthDate: '1800' })]
    expect(ids(sortPeople(people, 'birthAsc', 'hu'))).toEqual(['old', 'young', 'none'])
    expect(ids(sortPeople(people, 'birthDesc', 'hu'))).toEqual(['young', 'old', 'none'])
  })
})

describe('searchPeople', () => {
  it('searches other names too and leaves out the rest', () => {
    const people = [person('a', { givenName: 'Anna', surname: 'Kis' }), person('b', { givenName: 'Béla', surname: 'Nagy' })]
    expect(ids(searchPeople(people, 'Schmidt', new Map([['b', ['Béla Schmidt']]])))).toEqual(['b'])
  })
})
