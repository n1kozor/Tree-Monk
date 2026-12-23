import { describe, expect, it } from 'vitest'
import type { Family, Person } from '@shared/types'
import { inOrderOfMarriage } from '@shared/unions'

const people = new Map(
  Object.entries({ young: '1900', old: '1860', son: '1899-05-01', nobody: null }).map(([id, birthDate]) => [
    id,
    { id, birthDate } as Person
  ])
)
const union = (id: string, wifeId: string | null, more: Partial<Family> = {}): Family =>
  ({ id, husbandId: 'me', wifeId, childIds: [], marriageDate: null, marriageOrder: null, gedcomId: null, ...more }) as Family
const ordered = (...unions: Family[]): string[] => inOrderOfMarriage(unions, 'me', people).map((f) => f.id)

describe('the order of marriages', () => {
  it('goes by the wedding, or else by the first child', () => {
    const wed = union('wed', 'old', { marriageDate: '1904-02-01' })
    expect(ordered(wed, union('with son', 'young', { childIds: ['son'] }))).toEqual(['with son', 'wed'])
  })

  it('goes by the age of the partners when nothing else is known', () => {
    expect(ordered(union('unknown', null), union('second', 'young'), union('first', 'old'))).toEqual([
      'first',
      'second',
      'unknown'
    ])
  })

  it('keeps the order a file gave where the file has no dates', () => {
    const [a, b, c] = [
      union('a', 'nobody', { gedcomId: '@F2@' }),
      union('b', 'young', { gedcomId: '@F1@' }),
      union('c', 'old', { gedcomId: '@F3@' })
    ]
    expect(ordered(a, b, c)).toEqual(['a', 'b', 'c'])
    expect(ordered(a, b, c, union('wed', null, { gedcomId: '@F4@', marriageDate: '1890' }))).toEqual(['wed', 'a', 'b', 'c'])
  })

  it('puts a marriage with a number where it says, and the others around it', () => {
    const second = union('second', null, { marriageDate: '1890', marriageOrder: 2 })
    expect(ordered(second, union('third', null, { marriageDate: '1910' }), union('first', null, { marriageDate: '1901' }))).toEqual([
      'first',
      'second',
      'third'
    ])
    expect(ordered(second, union('only', null))).toEqual(['only', 'second'])
  })
})
