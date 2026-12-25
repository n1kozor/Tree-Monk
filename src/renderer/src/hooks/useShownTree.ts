import { useMemo } from 'react'
import { openPart, shownTree, type ShownTree } from '@/lib/treePart'
import { useAppStore } from '@/store/useAppStore'

/** The people and families there are to see: of the whole tree, or of the part that is open. */
export function useShownTree(): ShownTree {
  const people = useAppStore((s) => s.people)
  const families = useAppStore((s) => s.families)
  const part = useAppStore((s) => openPart(s.treeParts, s.peopleById))
  return useMemo(() => shownTree(people, families, part), [people, families, part])
}
