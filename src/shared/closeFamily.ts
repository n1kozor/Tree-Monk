import { dateSortKey } from '@shared/dates'
import type { Family, Person } from '@shared/types'

type ById = ReadonlyMap<string, Person>

/** Children of one parent only, by the other parent. */
interface HalfSiblings {
  family: Family
  otherParent: Person | undefined
  children: Person[]
}

export interface CloseFamily {
  /** Every couple the person is a child of: the birth parents, then others. */
  parents: Family[]
  siblings: Person[]
  halfSiblings: HalfSiblings[]
  /** The person's own marriages and partnerships, the first one first. */
  unions: Family[]
}

export const spouseIn = (family: Family, personId: string): string | null =>
  family.husbandId === personId ? family.wifeId : family.husbandId

const byBirth = (a: Person, b: Person): number => dateSortKey(a.birthDate) - dateSortKey(b.birthDate)

/** The children of a couple, the eldest first; those without a date come last. */
export function childrenOf(family: Family, byId: ById): Person[] {
  return family.childIds.flatMap((id) => byId.get(id) ?? []).sort(byBirth)
}

/** By the date of the wedding, or else by the age of the spouse; one that is known to
 *  be, say, the second marriage goes to the second place. */
function inOrder(unions: readonly Family[], personId: string, byId: ById): Family[] {
  const age = (f: Family): number => dateSortKey(byId.get(spouseIn(f, personId) ?? '')?.birthDate)
  const when = (f: Family): number => dateSortKey(f.marriageDate, 0) || age(f)
  const ordered = unions.filter((f) => !f.marriageOrder).sort((a, b) => when(a) - when(b))
  const numbered = unions.filter((f) => f.marriageOrder).sort((a, b) => a.marriageOrder! - b.marriageOrder!)
  for (const f of numbered) ordered.splice(f.marriageOrder! - 1, 0, f)
  return ordered
}

export function closeFamily(personId: string, families: readonly Family[], byId: ById): CloseFamily {
  const parents = families.filter((f) => f.childIds.includes(personId))
  const others = (family: Family): Person[] => childrenOf(family, byId).filter((p) => p.id !== personId)
  const [first] = parents
  const known = [first?.husbandId, first?.wifeId].filter(Boolean)
  const halfSiblings = families.flatMap((family): HalfSiblings[] => {
    const byHusband = known.includes(family.husbandId)
    if (family.id === first?.id || !(byHusband || known.includes(family.wifeId))) return []
    const children = others(family)
    if (!children.length) return []
    return [{ family, children, otherParent: byId.get((byHusband ? family.wifeId : family.husbandId) ?? '') }]
  })
  return {
    parents,
    siblings: first ? others(first) : [],
    halfSiblings: halfSiblings.sort((a, b) => byBirth(a.children[0], b.children[0])),
    unions: inOrder(
      families.filter((f) => f.husbandId === personId || f.wifeId === personId),
      personId,
      byId
    )
  }
}
