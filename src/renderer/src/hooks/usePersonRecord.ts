import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Person, PersonInput } from '@shared/types'
import { smartNormalizeDate } from '@/lib/smartDate'
import { useAppStore } from '@/store/useAppStore'

const DATES = ['birthDate', 'christeningDate', 'deathDate', 'burialDate'] as const
export type DateField = (typeof DATES)[number]

/** Somebody's record with what is being typed on top of it. */
export interface PersonRecord {
  person: Person
  /** Whether something typed there waits to be saved. */
  unsaved: (field: keyof PersonInput) => boolean
  /** Shows a change without storing it yet. */
  type: (changes: PersonInput) => void
  /** Stores what was typed, and these changes with it. */
  save: (changes?: PersonInput) => Promise<void>
  /** Stores a date the way the app writes dates. */
  saveDate: (field: DateField) => Promise<void>
  /** Stores whatever waits, as if every field had been left. */
  saveAll: () => Promise<void>
}

/** As it is to be stored: without stray spaces, and nothing rather than an empty text. */
function tidy(field: string, value: unknown): unknown {
  if (typeof value !== 'string') return value
  const text = field === 'notes' ? value.trimEnd() : value.trim()
  return text || (field === 'givenName' || field === 'surname' ? '' : null)
}

/**
 * Lets somebody's record be edited. Only what was changed is stored, so two places
 * that show the same person never write over each other, and whatever is still unsaved
 * is stored when the editor closes. Mount the component that uses it anew (`key`) for
 * each person.
 */
export function usePersonRecord(stored: Person): PersonRecord {
  const { id } = stored
  const [typed, setTyped] = useState<PersonInput>({})
  // A field is left right after its last letter, before React has shown it.
  const latest = useRef({ stored, typed })
  latest.current.stored = stored

  const change = useCallback((next: PersonInput) => {
    latest.current.typed = next
    setTyped(next)
  }, [])
  const type = useCallback((changes: PersonInput) => change({ ...latest.current.typed, ...changes }), [change])

  const save = useCallback(
    async (changes: PersonInput = {}) => {
      type(changes)
      const sent = Object.entries(latest.current.typed)
      const was = latest.current.stored as unknown as Record<string, unknown>
      const news = sent
        .map(([field, value]) => [field, tidy(field, value)] as const)
        .filter(([field, value]) => (value || null) !== (was[field] || null))
      const { peopleById, refreshPeople } = useAppStore.getState()
      if (news.length && peopleById.has(id)) {
        await window.api.people.update(id, Object.fromEntries(news))
        await refreshPeople()
      }
      // What was typed on in the meantime is not lost.
      const now = latest.current.typed as Record<string, unknown>
      const saved = Object.fromEntries(sent)
      change(Object.fromEntries(Object.entries(now).filter(([f, v]) => !(f in saved) || saved[f] !== v)))
    },
    [id, type, change]
  )
  /** Stores what was typed, these dates of it in the way the app writes them. */
  const tidyDates = useCallback(
    async (fields: readonly DateField[]) => {
      const { typed } = latest.current
      const dates = fields
        .filter((field) => field in typed)
        .map(async (field) => [field, await smartNormalizeDate(typed[field] ?? '')])
      await save(Object.fromEntries(await Promise.all(dates)))
    },
    [save]
  )
  const saveDate = useCallback((field: DateField) => tidyDates([field]), [tidyDates])
  const saveAll = useCallback(() => tidyDates(DATES), [tidyDates])

  useEffect(() => () => void saveAll(), [saveAll])

  const person = useMemo(() => ({ ...stored, ...typed }) as Person, [stored, typed])
  return { person, unsaved: (field) => field in typed, type, save, saveDate, saveAll }
}
