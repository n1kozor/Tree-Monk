import { describe, expect, it } from 'vitest'
import type { Family, Person } from '@shared/types'
import { parseTreeParts, type TreePart } from '@shared/treeParts'
import { onlyShown, openPart, shownTree } from '../treePart'

const person = (id: string): Person => ({ id, givenName: id, surname: 'Minta' }) as Person
const family = (id: string, husbandId: string | null, wifeId: string | null, childIds: string[] = []): Family =>
  ({ id, husbandId, wifeId, childIds }) as Family

// Pál and Éva have Anna; Anna married Béla, whose parents are in the tree as well.
const people = ['pal', 'eva', 'anna', 'bela', 'belaApja', 'belaAnyja', 'gyerek'].map(person)
const families = [
  family('f1', 'pal', 'eva', ['anna']),
  family('f2', 'bela', 'anna', ['gyerek']),
  family('f3', 'belaApja', 'belaAnyja', ['bela'])
]
const byId = new Map(people.map((p) => [p.id, p]))
const part = (over: Partial<TreePart>): TreePart => ({ id: 'r', rootId: 'anna', scope: 'blood', spouses: false, ...over })
const names = (p: TreePart | null): string[] => shownTree(people, families, p).people.map(({ id }) => id)

describe('a part of the tree', () => {
  it('shows everybody until a part is open', () => {
    expect(shownTree(people, families, null)).toMatchObject({ people, families, ids: null, part: null })
  })

  it('shows the relatives, the ancestors or the descendants of somebody', () => {
    expect(names(part({}))).toEqual(['pal', 'eva', 'anna', 'gyerek'])
    expect(names(part({ spouses: true }))).toEqual(['pal', 'eva', 'anna', 'bela', 'gyerek'])
    expect(names(part({ scope: 'ancestors' }))).toEqual(['pal', 'eva', 'anna'])
    expect(names(part({ rootId: 'pal', scope: 'descendants' }))).toEqual(['pal', 'anna', 'gyerek'])
  })

  it('has whoever is added to the tree at once, if they belong there', () => {
    const grown = [...families, family('f4', 'gyerek', null, ['unoka'])]
    const shown = shownTree([...people, person('unoka')], grown, part({ scope: 'descendants' }))
    expect([...(shown.ids ?? [])]).toEqual(['anna', 'gyerek', 'unoka'])
  })

  it('draws nobody from outside, and no family of a single person', () => {
    const { families: near, ids } = shownTree(people, families, part({ scope: 'descendants', rootId: 'bela' }))
    expect(onlyShown(near, ids)).toEqual([family('f2', 'bela', null, ['gyerek'])])
    const line = shownTree(people, families, part({ scope: 'ancestors' }))
    expect(onlyShown(line.families, line.ids).map((f) => f.id)).toEqual(['f1'])
  })

  it('is the whole tree again when the one it starts from is gone', () => {
    const parts = { parts: [part({ rootId: 'torolt' })], openId: 'r' }
    expect(openPart(parts, byId)).toBeNull()
    expect(openPart({ parts: [part({})], openId: 'r' }, byId)?.rootId).toBe('anna')
    expect(openPart({ parts: [part({})], openId: null }, byId)).toBeNull()
  })

  it('reads what was stored, and nothing at all from anything else', () => {
    const stored = { parts: [part({})], openId: 'r' }
    expect(parseTreeParts(JSON.stringify(stored))).toEqual(stored)
    for (const other of [null, '', '{', '{}', 'null']) expect(parseTreeParts(other).parts).toEqual([])
  })
})
