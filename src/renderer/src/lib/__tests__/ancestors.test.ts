import { describe, expect, it } from 'vitest'
import { computeBloodConnections } from '@/lib/bloodConnections'
import { buildBirthParents, computePedigreeCollapse, sosaPath } from '@/lib/pedigreeCollapse'
import type { ChildRelation, Family } from '@shared/types'

const family = (father: string | null, mother: string | null, children: string[], relation?: ChildRelation): Family =>
  ({
    id: `${father}+${mother}`,
    husbandId: father,
    wifeId: mother,
    childIds: children,
    childRelations: relation ? Object.fromEntries(children.map((id) => [id, { father: relation, mother: relation }])) : {}
  }) as unknown as Family

const everybody = (families: Family[]): Set<string> =>
  new Set(families.flatMap((f) => [f.husbandId, f.wifeId, ...f.childIds]).filter((id): id is string => !!id))

// The parents of "me" are cousins: my grandfathers were brothers.
const COUSINS = [
  family('old-man', 'old-woman', ['brother-1', 'brother-2']),
  family('brother-1', 'wife-1', ['father']),
  family('brother-2', 'wife-2', ['mother']),
  family('father', 'mother', ['me'])
]

const collapse = (families: Family[], root: string): ReturnType<typeof computePedigreeCollapse> => {
  const ids = everybody(families)
  return computePedigreeCollapse(root, ids, buildBirthParents(families, ids))
}

describe('pedigree collapse', () => {
  it('finds ancestors reached by two lines, at both of their places', () => {
    const result = collapse(COUSINS, 'me')
    expect(result).toMatchObject({ generations: 3, positions: 10, distinct: 8, truncated: false })
    expect(result.implexPct).toBeCloseTo(20)
    expect(result.collapsed.map((c) => [c.personId, c.occurrences.map((o) => o.sosa)])).toEqual([
      ['old-man', [8, 12]],
      ['old-woman', [9, 13]]
    ])
  })

  it('follows blood only', () => {
    const adopted = [...COUSINS.slice(0, 2), family('brother-2', 'wife-2', ['mother'], 'adopted'), COUSINS[3]]
    expect(collapse(adopted, 'me')).toMatchObject({ positions: 6, collapsed: [] })
  })

  it('ends a line in which somebody is their own ancestor', () => {
    const loop = [family('father', null, ['me']), family('me', null, ['father'])]
    expect(collapse(loop, 'me')).toMatchObject({ positions: 1, generations: 1, truncated: false })
  })

  it('says that it was cut short only when there was more to follow', () => {
    const line = (length: number): Family[] => Array.from({ length }, (_, i) => family(`p${i + 1}`, null, [`p${i}`]))
    expect(collapse(line(25), 'p0')).toMatchObject({ generations: 25, truncated: false })
    expect(collapse(line(26), 'p0')).toMatchObject({ generations: 25, truncated: true })
  })

  it('names everybody on the way to an ancestor', () => {
    const parents = buildBirthParents(COUSINS, everybody(COUSINS))
    expect(sosaPath('me', 13, parents)).toEqual(['me', 'mother', 'brother-2', 'old-woman'])
  })
})

describe('blood connections', () => {
  it('leads two cousins to the couple they both descend from, and no farther', () => {
    const older = [...COUSINS, family('oldest-man', null, ['old-man'])]
    const { connections, truncated } = computeBloodConnections('father', 'mother', older, everybody(older))
    expect(truncated).toBe(false)
    expect(connections).toEqual([
      {
        ids: ['old-man', 'old-woman'],
        genA: 2,
        genB: 2,
        pathA: ['father', 'brother-1', 'old-man'],
        pathB: ['mother', 'brother-2', 'old-man']
      }
    ])
  })

  it('finds nothing between people who only married', () => {
    expect(computeBloodConnections('brother-1', 'wife-1', COUSINS, everybody(COUSINS)).connections).toEqual([])
  })
})
