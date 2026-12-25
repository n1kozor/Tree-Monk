import type { Family, Person } from '@shared/types'
import type { TreePart, TreeParts } from '@shared/treeParts'
import { scopePeople } from './dashboardScope'

/** The part that is open. One whose starting person is gone does not count. */
export function openPart({ parts, openId }: TreeParts, peopleById: ReadonlyMap<string, Person>): TreePart | null {
  const part = parts.find((p) => p.id === openId)
  return part && peopleById.has(part.rootId) ? part : null
}

export interface ShownTree {
  people: Person[]
  families: Family[]
  /** Who is in it; null: everybody. */
  ids: ReadonlySet<string> | null
  part: TreePart | null
}

let last: { from: readonly [Person[], Family[], TreePart | null]; shown: ShownTree } | null = null

/** What there is to see: the whole tree, or the part of it that is open. Every page asks
 *  for the same one, so it is worked out once. */
export function shownTree(people: Person[], families: Family[], part: TreePart | null): ShownTree {
  if (last && last.from[0] === people && last.from[1] === families && last.from[2] === part) return last.shown
  let shown: ShownTree = { people, families, ids: null, part }
  if (part) {
    const inside = scopePeople(people, families, {
      scope: part.scope,
      rootId: part.rootId,
      includeSpouses: part.spouses
    })
    shown = { people: inside.people, families: inside.families, ids: inside.ids, part }
  }
  last = { from: [people, families, part], shown }
  return shown
}

/** Families with nobody in them who is not shown, and without those of whom only one
 *  person is left: what can be drawn on its own. */
export function onlyShown(families: Family[], ids: ReadonlySet<string> | null): Family[] {
  if (!ids) return families
  const inside = (id: string | null): string | null => (id && ids.has(id) ? id : null)
  return families
    .map((family) => ({
      ...family,
      husbandId: inside(family.husbandId),
      wifeId: inside(family.wifeId),
      childIds: family.childIds.filter((id) => ids.has(id))
    }))
    .filter(({ husbandId, wifeId, childIds }) => Number(!!husbandId) + Number(!!wifeId) + childIds.length > 1)
}
