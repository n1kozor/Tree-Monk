import { describe, expect, it } from 'vitest'
import type { Family, Person } from '@shared/types'
import { closeFamily } from '../closeFamily'

const people = new Map(
  Object.entries({
    father: '1850',
    mother: '1855',
    stepmother: '1870',
    me: '1880',
    sister: '1878',
    brother: '1883-05',
    half: '1895',
    first: '1882',
    second: '1890',
    adoptive: '1845'
  }).map(([id, birthDate]) => [id, { id, birthDate, givenName: id, surname: '' } as Person])
)
const family = (id: string, husbandId: string | null, wifeId: string | null, childIds: string[], more = {}): Family =>
  ({ id, husbandId, wifeId, childIds, ...more }) as Family
const ids = (list: { id: string }[]): string[] => list.map((each) => each.id)

describe('closeFamily', () => {
  it('finds nobody around somebody who stands alone', () => {
    expect(closeFamily('me', [], people)).toEqual({ bornInto: [], siblings: [], half: [], unions: [] })
  })

  it('puts the parents by birth before those by adoption', () => {
    const adoption = family('a', 'adoptive', null, ['me'], { childRelations: { me: { father: 'adopted' } } })
    const birth = family('b', 'father', 'mother', ['me', 'brother', 'sister'])
    const found = closeFamily('me', [adoption, birth], people)
    expect(ids(found.bornInto)).toEqual(['b', 'a'])
    expect(ids(found.siblings)).toEqual(['sister', 'brother'])
  })

  it('tells half-siblings apart, with the parent they do not share', () => {
    const { half, siblings } = closeFamily(
      'me',
      [family('b', 'father', 'mother', ['me', 'sister']), family('c', 'father', 'stepmother', ['half'])],
      people
    )
    expect(ids(siblings)).toEqual(['sister'])
    expect(half.map((h) => [h.otherParent?.id, ids(h.children)])).toEqual([['stepmother', ['half']]])
  })

  it('takes the children of the same couple entered twice for full siblings', () => {
    const { half, siblings } = closeFamily(
      'me',
      [family('b', 'father', 'mother', ['me']), family('c', 'father', 'mother', ['brother'])],
      people
    )
    expect(half).toEqual([])
    expect(ids(siblings)).toEqual(['brother'])
  })

  it('orders marriages by their date, or by when they must have begun', () => {
    const later = family('later', 'me', 'first', [], { marriageDate: '1904-02-01' })
    const undated = family('undated', 'me', null, ['son'])
    const withSon = new Map([...people, ['son', { id: 'son', birthDate: '1899-05-01' } as Person]])
    const { unions } = closeFamily('me', [later, undated], withSon)
    expect(unions.map((u) => u.family.id)).toEqual(['undated', 'later'])
  })

  it('puts a marriage with a number where it says, and the others around it', () => {
    const second = family('second', 'me', null, [], { marriageDate: '1890', marriageOrder: 2 })
    const third = family('third', 'me', null, [], { marriageDate: '1910' })
    const first = family('first', 'me', null, [], { marriageDate: '1901' })
    const { unions } = closeFamily('me', [second, third, first], people)
    expect(unions.map((u) => u.family.id)).toEqual(['first', 'second', 'third'])
  })
})
