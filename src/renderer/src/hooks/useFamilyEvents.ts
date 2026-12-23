import { useEffect, useState } from 'react'
import type { EventRecord } from '@shared/types'
import { useAppStore } from '@/store/useAppStore'

const NONE: ReadonlyMap<string, EventRecord[]> = new Map()

/** The events of every couple — engagements, weddings, divorces — by family. */
export function useFamilyEvents(): ReadonlyMap<string, EventRecord[]> {
  const families = useAppStore((s) => s.families)
  const [byFamily, setByFamily] = useState(NONE)
  useEffect(() => {
    let stale = false
    window.api.events
      .forAllFamilies()
      .then((events) => {
        if (stale) return
        const map = new Map<string, EventRecord[]>()
        for (const e of events) {
          const list = map.get(e.ownerId)
          if (list) list.push(e)
          else map.set(e.ownerId, [e])
        }
        setByFamily(map)
      })
      .catch(() => undefined) // the marriage date on the family itself still counts
    return () => {
      stale = true
    }
  }, [families])
  return byFamily
}
