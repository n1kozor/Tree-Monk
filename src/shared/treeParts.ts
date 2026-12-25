/**
 * A part of a family tree to work in: somebody and their relatives, ancestors or
 * descendants. It is a way of looking at the tree, not a copy: nothing is stored twice,
 * and whoever is added to the tree is in the part at once if they belong there.
 */
export interface TreePart {
  id: string
  /** Whom it starts from. */
  rootId: string
  scope: 'blood' | 'ancestors' | 'descendants'
  /** Whether those who married in belong to it. */
  spouses: boolean
}

/** The parts of one tree, kept in its own database. */
export interface TreeParts {
  parts: TreePart[]
  /** The one that is open; null: the whole tree. */
  openId: string | null
}

export const NO_PARTS: TreeParts = { parts: [], openId: null }

export function parseTreeParts(stored: string | null): TreeParts {
  try {
    const { parts, openId } = JSON.parse(stored ?? '') as TreeParts
    return Array.isArray(parts) ? { parts, openId: openId ?? null } : NO_PARTS
  } catch {
    return NO_PARTS
  }
}
