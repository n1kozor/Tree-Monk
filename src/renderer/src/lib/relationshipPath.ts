import type { RelationKind, RelationshipPath } from '@shared/types'
import type { BloodConnection } from './bloodConnections'

/** People in a row, and what each one is to the one before. */
export interface Chain {
  ids: string[]
  relations: RelationKind[]
}

export const chainOf = (path: RelationshipPath): Chain => ({
  ids: path.nodes.map((n) => n.id),
  relations: path.relations
})

/** Up to the common ancestor and down again on the other side. */
export function chainThrough({ pathA, pathB }: BloodConnection): Chain {
  const down = pathB.slice(0, -1).reverse()
  return {
    ids: [...pathA, ...down],
    relations: [...pathA.slice(1).map(() => 'parent' as const), ...down.map(() => 'child' as const)]
  }
}

/**
 * Where everybody of a chain stands, in columns and generations, like in a family tree:
 * parents above, children below, spouses side by side. Who links two branches — an
 * ancestor of both, or a child of two — stands between their columns.
 */
export function standings(relations: readonly RelationKind[]): { column: number; row: number }[] {
  const places = [{ column: 0, row: 0 }]
  let column = 0
  let row = 0
  relations.forEach((relation, i) => {
    const before = relations[i - 1]
    if (relation === 'spouse') column++
    else {
      if (before && before !== 'spouse' && before !== relation) {
        places[i].column += 0.5
        column++
      }
      row += relation === 'parent' ? -1 : 1
    }
    places.push({ column, row })
  })
  const top = Math.min(...places.map((p) => p.row))
  return places.map((p) => ({ column: p.column, row: p.row - top }))
}
