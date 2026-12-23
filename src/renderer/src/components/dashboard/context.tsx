import { createContext, useContext } from 'react'
import type { ListOf } from '@/components/common/PeopleListDialog'
import type { FamilyRow } from '@/lib/familyStats'
import type { Facts } from '@/lib/stats'

/** What every part of the statistics counts, and how it shows who it counted. */
export interface Stats {
  facts: readonly Facts[]
  /** The families of those people. */
  rows: readonly FamilyRow[]
  /** The current year. */
  now: number
  openList: (title: string, ids: readonly string[], of?: ListOf['of']) => void
  openPerson: (id: string) => void
}

const Context = createContext<Stats | null>(null)

export const StatsProvider = Context.Provider

export function useStats(): Stats {
  const stats = useContext(Context)
  if (!stats) throw new Error('useStats outside of <StatsProvider>')
  return stats
}
