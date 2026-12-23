import { describe, expect, it } from 'vitest'
import type { Person } from '@shared/types'
import { matchTreeFilter, NO_TREE_FILTER, type TreeFilter } from '../treeFilter'

const person = (id: string, more: Partial<Person>): Person =>
  ({ id, givenName: '', surname: '', sex: 'U', birthDate: null, deathDate: null, birthPlace: null, deathPlace: null, occupation: null, ...more }) as Person

const people = [
  person('a', { givenName: 'Ágnes Mária', surname: 'Szűcs', sex: 'F', birthDate: '1881-04-02', birthPlace: 'Mezőkövesd' }),
  person('b', { givenName: 'András', surname: 'Szücs', sex: 'M', birthDate: 'ABT 1850', occupation: 'Szűcsmester' }),
  person('c', { givenName: 'Lajos', surname: 'Bíró', sex: 'M', deathPlace: 'Mezőkövesd' })
]
const found = (filter: Partial<TreeFilter>): string[] | undefined => {
  const ids = matchTreeFilter(people, { ...NO_TREE_FILTER, ...filter })
  return ids && [...ids]
}

describe('matchTreeFilter', () => {
  it('finds nobody in particular while nothing is asked for', () => {
    expect(found({})).toBeUndefined()
    expect(found({ surname: '  ' })).toBeUndefined()
  })
  it('does not mind accents and capitals', () => {
    expect(found({ surname: 'szucs' })).toEqual(['a', 'b'])
    expect(found({ given: 'mária' })).toEqual(['a'])
    expect(found({ occupation: 'SZUCS' })).toEqual(['b'])
  })
  it('takes the place of birth and that of death', () => {
    expect(found({ place: 'mezokovesd' })).toEqual(['a', 'c'])
  })
  it('wants everything asked for at once', () => {
    expect(found({ surname: 'szucs', from: '1860' })).toEqual(['a'])
    expect(found({ sex: 'M', to: '1900' })).toEqual(['b'])
    expect(found({ surname: 'szucs', sex: 'M', from: '1860' })).toEqual([])
  })
})
