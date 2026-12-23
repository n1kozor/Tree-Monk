/**
 * Pedigree collapse ("ősvesztés" / Ahnenschwund) detection.
 *
 * Walks the WHOLE ancestor tree of a root person along EVERY path — Ahnentafel
 * (Sosa) numbering: root=1, father(n)=2n, mother(n)=2n+1 — deliberately WITHOUT
 * deduplication, so an ancestor reached through two different branches occupies
 * two positions. Everyone holding 2+ positions is a collapsed ancestor.
 *
 * Only BIRTH parent links are followed (adopted/foster/step lines carry no
 * blood collapse). Dirty-data "own ancestor" loops are guarded per-path, and a
 * generation cap + position fuse keep pathological trees from exploding.
 */
import type { Family } from '@shared/types'
import { isBirthLink } from './parentLinks'

export interface ParentLink {
  father: string | null
  mother: string | null
}

export interface CollapseOccurrence {
  /** Ahnentafel position (root = 1, father = 2n, mother = 2n+1). */
  sosa: number
  /** Generation distance from the root (parents = 1). */
  gen: number
}

export interface CollapsedAncestor {
  personId: string
  count: number
  occurrences: CollapseOccurrence[]
}

export interface CollapseResult {
  rootId: string
  /** Deepest generation actually reached. */
  generations: number
  /** Ancestor POSITIONS filled (root excluded) — with collapse ≥ distinct. */
  positions: number
  /** Distinct persons among those positions. */
  distinct: number
  /** Implex (Ahnenschwund) %: share of positions occupied by repeats. */
  implexPct: number
  /** Ancestors occupying 2+ positions — most-collapsed first. */
  collapsed: CollapsedAncestor[]
  /** True when a safety cap cut the walk short (result still usable). */
  truncated: boolean
}

const MAX_GEN = 25
const MAX_POSITIONS = 200_000

interface Position {
  id: string
  sosa: number
  gen: number
  /** The child this parent was reached from. */
  child: Position | null
}

const isOwnAncestor = (id: string, position: Position): boolean => {
  for (let p: Position | null = position; p; p = p.child) if (p.id === id) return true
  return false
}

/**
 * Visits every ancestor of `rootId` along every line, generation by generation: whoever
 * is reached by two lines is visited twice. Answers whether the limits above cut it short.
 */
export function walkAncestors(
  rootId: string,
  validIds: Set<string>,
  parents: Map<string, ParentLink>,
  visit: (id: string, at: CollapseOccurrence) => void
): boolean {
  let truncated = false
  const queue: Position[] = [{ id: rootId, sosa: 1, gen: 0, child: null }]
  for (let i = 0; i < queue.length; i++) {
    const here = queue[i]
    const { id, sosa, gen } = here
    if (gen > 0) visit(id, { sosa, gen })
    const { father, mother } = parents.get(id) ?? {}
    for (const [parent, number] of [[father, 2 * sosa], [mother, 2 * sosa + 1]] as const) {
      // Somebody recorded as their own ancestor is a mistake in the tree: that line ends.
      if (!parent || !validIds.has(parent) || isOwnAncestor(parent, here)) continue
      if (gen < MAX_GEN && queue.length <= MAX_POSITIONS) queue.push({ id: parent, sosa: number, gen: gen + 1, child: here })
      else truncated = true
    }
  }
  return truncated
}

/**
 * child → biological {father, mother}. A child linked into several families
 * (birth + adoptive) resolves to the birth-side parents; duplicate/messy birth
 * rows fill each slot only once so no branch is walked twice.
 */
export function buildBirthParents(families: Family[], validIds: Set<string>): Map<string, ParentLink> {
  const parents = new Map<string, ParentLink>()
  for (const f of families) {
    for (const cid of f.childIds) {
      if (!validIds.has(cid)) continue
      const rel = f.childRelations?.[cid]
      const cur = parents.get(cid) ?? { father: null, mother: null }
      if (!cur.father && f.husbandId && validIds.has(f.husbandId) && isBirthLink(rel?.father)) cur.father = f.husbandId
      if (!cur.mother && f.wifeId && validIds.has(f.wifeId) && isBirthLink(rel?.mother)) cur.mother = f.wifeId
      parents.set(cid, cur)
    }
  }
  return parents
}

export function computePedigreeCollapse(
  rootId: string,
  validIds: Set<string>,
  parents: Map<string, ParentLink>
): CollapseResult {
  const occ = new Map<string, CollapseOccurrence[]>()
  let positions = 0
  let generations = 0
  const truncated = walkAncestors(rootId, validIds, parents, (id, at) => {
    positions++
    generations = at.gen // generation by generation: the last one is the farthest
    const list = occ.get(id)
    if (list) list.push(at)
    else occ.set(id, [at])
  })

  const collapsed: CollapsedAncestor[] = []
  for (const [personId, occurrences] of occ) {
    if (occurrences.length < 2) continue
    occurrences.sort((a, b) => a.sosa - b.sosa)
    collapsed.push({ personId, count: occurrences.length, occurrences })
  }
  collapsed.sort((a, b) => b.count - a.count || a.occurrences[0].gen - b.occurrences[0].gen)

  const distinct = occ.size
  return {
    rootId,
    generations,
    positions,
    distinct,
    implexPct: positions > 0 ? ((positions - distinct) / positions) * 100 : 0,
    collapsed,
    truncated
  }
}

/**
 * The persons along the root→ancestor path a Sosa number encodes (root first):
 * the bits after the leading 1, MSB→LSB, read 0=father / 1=mother.
 */
export function sosaPath(rootId: string, sosa: number, parents: Map<string, ParentLink>): string[] {
  const bits: number[] = []
  for (let s = sosa; s > 1; s = Math.floor(s / 2)) bits.push(s % 2)
  bits.reverse()
  const path = [rootId]
  let cur = rootId
  for (const b of bits) {
    const next = b === 0 ? parents.get(cur)?.father : parents.get(cur)?.mother
    if (!next) return path // broken link — return what resolved
    path.push(next)
    cur = next
  }
  return path
}
