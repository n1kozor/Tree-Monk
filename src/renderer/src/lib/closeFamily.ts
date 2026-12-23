import { dateSortKey } from '@shared/dates'
import type { Family, Person } from '@shared/types'
import { inOrderOfMarriage } from '@shared/unions'
import { isBirthChild } from '@/lib/parentLinks'

export interface Union {
  family: Family
  partner?: Person
  children: Person[]
}

/** Somebody's parents, brothers and sisters, partners and children. */
export interface CloseFamily {
  /** The couples whose child the person is; the one by birth first. */
  bornInto: Family[]
  siblings: Person[]
  /** The children one of the parents has with somebody else. */
  half: { family: Family; otherParent?: Person; children: Person[] }[]
  /** The couples the person is one of, first to last. */
  unions: Union[]
}

export function closeFamily(
  id: string,
  families: readonly Family[],
  peopleById: ReadonlyMap<string, Person>
): CloseFamily {
  const personOf = (each: string | null): Person | undefined => (each ? peopleById.get(each) : undefined)
  const byBirth = (a: Person, b: Person): number => dateSortKey(a.birthDate) - dateSortKey(b.birthDate)
  /** The children of a couple but for the person, oldest first. */
  const childrenOf = (f: Family): Person[] =>
    f.childIds.flatMap((each) => (each !== id && personOf(each)) || []).sort(byBirth)

  const bornInto = families
    .filter((f) => f.childIds.includes(id))
    .sort((a, b) => Number(isBirthChild(b, id)) - Number(isBirthChild(a, id)))
  const [home] = bornInto
  const parents = new Set([home?.husbandId, home?.wifeId].filter(Boolean))
  const isParent = (each: string | null): boolean => !!each && parents.has(each)

  const siblings = home ? childrenOf(home) : []
  const half: CloseFamily['half'] = []
  for (const f of families) {
    if (bornInto.includes(f) || (!isParent(f.husbandId) && !isParent(f.wifeId))) continue
    const children = childrenOf(f)
    if (!children.length) continue
    // The same couple can be in the tree twice.
    if (isParent(f.husbandId) && isParent(f.wifeId)) siblings.push(...children)
    else half.push({ family: f, otherParent: personOf(isParent(f.husbandId) ? f.wifeId : f.husbandId), children })
  }

  const own = families.filter((f) => f.husbandId === id || f.wifeId === id)
  const unions = inOrderOfMarriage(own, id, peopleById).map((family) => ({
    family,
    partner: personOf(family.husbandId === id ? family.wifeId : family.husbandId),
    children: childrenOf(family)
  }))
  return {
    bornInto,
    siblings: siblings.sort(byBirth),
    half: half.sort((a, b) => byBirth(a.children[0], b.children[0])),
    unions
  }
}
