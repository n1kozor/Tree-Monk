import { useCallback } from 'react'
import type { Person } from '@shared/types'
import { useAppStore } from '@/store/useAppStore'

export interface Relatives {
  parents: Person[]
  spouses: Person[]
  children: Person[]
}

/** The closest relatives of whoever is asked about, as they are written in the tree. */
export function useRelatives(): (id: string) => Relatives {
  const families = useAppStore((s) => s.families)
  const peopleById = useAppStore((s) => s.peopleById)
  return useCallback(
    (id) => {
      const people = (ids: (string | null)[]): Person[] =>
        [...new Set(ids)].flatMap((each) => (each && each !== id && peopleById.get(each)) || [])
      const own = families.filter((f) => f.husbandId === id || f.wifeId === id)
      const bornInto = families.filter((f) => f.childIds.includes(id))
      return {
        parents: people(bornInto.flatMap((f) => [f.husbandId, f.wifeId])),
        spouses: people(own.flatMap((f) => [f.husbandId, f.wifeId])),
        children: people(own.flatMap((f) => f.childIds))
      }
    },
    [families, peopleById]
  )
}
