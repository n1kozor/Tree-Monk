import type { Family } from '@shared/types'
import { buildBirthParents, type ParentLink } from '@/lib/pedigreeCollapse'

/** How complete a pedigree is, generation by generation, and where it stops. */

export interface Generation {
  /** 1 = parents, 2 = grandparents, … */
  depth: number
  /** Places in a complete pedigree: 2^depth. */
  possible: number
  /** Places filled. */
  known: number
  /** The people in them — fewer than `known` where the lines cross. */
  ids: string[]
}

/** Someone in the pedigree with a parent still to be found. */
export interface OpenEnd {
  id: string
  /** Their Sosa number, the lowest one if they have several: the father's is
   *  twice that, the mother's one more. */
  sosa: number
  /** Generation of the missing parent. */
  depth: number
  missing: 'father' | 'mother' | 'both'
}

export interface AncestorCoverage {
  generations: Generation[]
  /** Nearest generation first. */
  openEnds: OpenEnd[]
}

const MAX_DEPTH = 40
const SIDES = ['father', 'mother'] as const

type Parents = ReadonlyMap<string, ParentLink>

/** Cuts the link that makes someone their own ancestor: a data error that would
 *  send every walk upwards in circles. */
function dropLoops(parents: Map<string, ParentLink>): void {
  const state = new Map<string, 'open' | 'done'>()
  const visit = (id: string): void => {
    state.set(id, 'open')
    const link = parents.get(id)
    for (const side of SIDES) {
      const parent = link?.[side]
      if (!link || !parent) continue
      if (state.get(parent) === 'open') link[side] = null
      else if (!state.has(parent)) visit(parent)
    }
    state.set(id, 'done')
  }
  for (const id of parents.keys()) if (!state.has(id)) visit(id)
}

/** Everyone's parents by birth; where none is recorded, by adoption. */
export function lineParents(families: Family[], ids: Set<string>): Map<string, ParentLink> {
  const parents = buildBirthParents(families, ids)
  for (const f of families) {
    for (const child of f.childIds) {
      const link = parents.get(child)
      const rel = f.childRelations?.[child]
      if (!link) continue
      if (!link.father && rel?.father === 'adopted' && f.husbandId && ids.has(f.husbandId)) link.father = f.husbandId
      if (!link.mother && rel?.mother === 'adopted' && f.wifeId && ids.has(f.wifeId)) link.mother = f.wifeId
    }
  }
  dropLoops(parents)
  return parents
}

const parentsOf = (parents: Parents, id: string): string[] =>
  SIDES.map((side) => parents.get(id)?.[side]).filter((p): p is string => !!p)

/** Generations in the longest line of descent that ends in one of `ids`. */
export function generationCount(ids: Iterable<string>, parents: Parents): number {
  const lengths = new Map<string, number>()
  const length = (id: string): number => {
    const known = lengths.get(id)
    if (known !== undefined) return known
    const n = 1 + Math.max(0, ...parentsOf(parents, id).map(length))
    lengths.set(id, n)
    return n
  }
  let longest = 0
  for (const id of ids) longest = Math.max(longest, length(id))
  return longest
}

/** The root's pedigree, counted by places: an ancestor reached along two lines
 *  fills two of them. `parents` must come from `lineParents`. */
export function ancestorCoverage(rootId: string, parents: Parents): AncestorCoverage {
  const generations: Generation[] = []
  const openEnds = new Map<string, OpenEnd>()
  // id → how many places of this generation the person fills, and the first of
  // them. Counting instead of listing them keeps deep, collapsed trees from
  // doubling at every step.
  let current = new Map([[rootId, { places: 1, sosa: 1 }]])

  for (let depth = 1; depth <= MAX_DEPTH; depth++) {
    const next: typeof current = new Map()
    for (const [id, { places, sosa }] of current) {
      const link = parents.get(id)
      if (!openEnds.has(id) && !(link?.father && link.mother)) {
        openEnds.set(id, { id, sosa, depth, missing: link?.father ? 'mother' : link?.mother ? 'father' : 'both' })
      }
      SIDES.forEach((side, i) => {
        const parent = link?.[side]
        if (!parent) return
        const seen = next.get(parent)
        const number = 2 * sosa + i
        next.set(parent, { places: (seen?.places ?? 0) + places, sosa: Math.min(seen?.sosa ?? number, number) })
      })
    }
    if (!next.size) break
    generations.push({
      depth,
      possible: 2 ** depth,
      known: [...next.values()].reduce((sum, { places }) => sum + places, 0),
      ids: [...next.keys()]
    })
    current = next
  }
  return { generations, openEnds: [...openEnds.values()].sort((a, b) => a.sosa - b.sosa) }
}
