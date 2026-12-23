import { describe, expect, it } from 'vitest'
import type { Person } from '@shared/types'
import { filterFamilies, NO_FAMILY_FILTER, searchFamilies, sortFamilies } from '@/lib/familyFilter'
import type { FamilyRow } from '@/lib/familyStats'

const person = (surname: string, givenName = 'Anna'): Person => ({ id: `${surname} ${givenName}`, surname, givenName }) as Person

const row = (id: string, r: Partial<FamilyRow> = {}): FamilyRow =>
  ({
    family: { id },
    husband: person('Kis', 'Pál'),
    wife: person('Nagy', 'Éva'),
    children: [],
    kind: 'married',
    marriageDate: null,
    marriagePlace: null,
    marriageYear: null,
    startYear: null,
    durationYears: null,
    divorced: false,
    remarriage: false,
    ...r
  }) as FamilyRow

const NONE = new Map<string, unknown>()
const ids = (rows: readonly FamilyRow[]): string[] => rows.map((r) => r.family.id)

describe('filterFamilies', () => {
  it('lets every family through without a filter', () => {
    const rows = [row('a'), row('b')]
    expect(filterFamilies(rows, NO_FAMILY_FILTER, NONE)).toEqual(rows)
  })

  it('leaves out weddings without a year once there is a range', () => {
    const rows = [row('1850', { marriageYear: 1850 }), row('1870', { marriageYear: 1870 }), row('?')]
    expect(ids(filterFamilies(rows, { ...NO_FAMILY_FILTER, from: '1860' }, NONE))).toEqual(['1870'])
    expect(ids(filterFamilies(rows, { ...NO_FAMILY_FILTER, to: '1860' }, NONE))).toEqual(['1850'])
  })

  it('narrows by the kind of the couple, by children and by place', () => {
    const rows = [
      row('a', { marriagePlace: 'Győr', children: [person('Kis')] }),
      row('b', { marriagePlace: 'Pécs' }),
      row('c', { kind: 'partner' })
    ]
    expect(ids(filterFamilies(rows, { ...NO_FAMILY_FILTER, kind: 'partner' }, NONE))).toEqual(['c'])
    expect(ids(filterFamilies(rows, { ...NO_FAMILY_FILTER, kids: 'with' }, NONE))).toEqual(['a'])
    expect(ids(filterFamilies(rows, { ...NO_FAMILY_FILTER, kids: 'without' }, NONE))).toEqual(['b', 'c'])
    expect(ids(filterFamilies(rows, { ...NO_FAMILY_FILTER, place: 'gyor' }, NONE))).toEqual(['a'])
  })

  it('wants every chosen trait at once', () => {
    const rows = [row('both', { divorced: true, wife: null }), row('one', { divorced: true }), row('kin')]
    expect(ids(filterFamilies(rows, { ...NO_FAMILY_FILTER, traits: ['divorced', 'oneSpouse'] }, NONE))).toEqual(['both'])
    expect(ids(filterFamilies(rows, { ...NO_FAMILY_FILTER, traits: ['related'] }, new Map([['kin', 1]])))).toEqual(['kin'])
  })
})

describe('searchFamilies', () => {
  it('puts a spouse before a child, and a child before a place', () => {
    const rows = [
      row('place', { marriagePlace: 'Halász' }),
      row('child', { children: [person('Halász')] }),
      row('spouse', { wife: person('Halász') }),
      row('none')
    ]
    expect(ids(searchFamilies(rows, 'halasz', new Map()))).toEqual(['spouse', 'child', 'place'])
  })
})

describe('sortFamilies', () => {
  const rows = [
    row('?', { husband: null, wife: null }),
    row('1900', { marriageDate: '1900-05-01', startYear: 1900, durationYears: 10 }),
    row('~1880', { startYear: 1880, children: [person('Kis'), person('Kis', 'Ede')] }),
    row('1880', { marriageDate: '1880-11-20', startYear: 1880, durationYears: 40 })
  ]

  it('has the unknown at the end in either direction', () => {
    expect(ids(sortFamilies(rows, 'marriageAsc', 'hu'))).toEqual(['1880', '~1880', '1900', '?'])
    expect(ids(sortFamilies(rows, 'marriageDesc', 'hu'))).toEqual(['1900', '~1880', '1880', '?'])
  })

  it('counts children and years', () => {
    expect(ids(sortFamilies(rows, 'children', 'hu'))[0]).toBe('~1880')
    expect(ids(sortFamilies(rows, 'duration', 'hu')).slice(0, 2)).toEqual(['1880', '1900'])
  })

  it('goes by the wife where the husband is not known', () => {
    const named = [row('z', { husband: person('Zala') }), row('a', { husband: null, wife: person('Ács') }), row('?', { husband: null, wife: null })]
    expect(ids(sortFamilies(named, 'name', 'hu'))).toEqual(['a', 'z', '?'])
  })
})
