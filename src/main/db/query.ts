import { AppSettings, Occupations, People } from './repo'
import { isComplete } from '@shared/queryRules'
import type { Person, PersonQuery, QueryField, QueryRule, SavedQuery } from '@shared/types'

// ---- Saved queries (persisted as a JSON blob in settings; no schema change) ----

const SAVED_KEY = 'saved_queries'

/** A collision-resistant local id without pulling in a crypto/uuid dependency
 *  (works in both the Electron main process and the browser demo build). */
function localId(): string {
  return `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

export function listSavedQueries(): SavedQuery[] {
  const raw = AppSettings.get(SAVED_KEY)
  if (!raw) return []
  try {
    const arr = JSON.parse(raw) as SavedQuery[]
    return Array.isArray(arr) ? arr : []
  } catch {
    return []
  }
}

function writeSaved(list: SavedQuery[]): SavedQuery[] {
  AppSettings.set(SAVED_KEY, JSON.stringify(list))
  return list
}

/** Saves the query under a name. If a saved query with the same (trimmed,
 *  case-insensitive) name exists, it is overwritten — so re-saving updates it. */
export function saveQuery(name: string, query: PersonQuery): SavedQuery[] {
  const clean = name.trim() || 'Lekérdezés'
  const list = listSavedQueries()
  const now = new Date().toISOString()
  const existing = list.find((q) => q.name.trim().toLowerCase() === clean.toLowerCase())
  if (existing) {
    existing.query = query
    existing.createdAt = now
    return writeSaved(list)
  }
  // Newest first so the most recent appears at the front of the chip row.
  return writeSaved([{ id: localId(), name: clean, query, createdAt: now }, ...list])
}

export function removeSavedQuery(id: string): SavedQuery[] {
  return writeSaved(listSavedQueries().filter((q) => q.id !== id))
}

const yearOf = (date: string | null): string => date?.match(/\b\d{4}\b/)?.[0] ?? ''

/** A person's values for a field; only of occupations there can be several. */
function valuesOf(p: Person, field: QueryField, occupations: ReadonlyMap<string, string[]>): string[] {
  const values =
    field === 'occupation'
      ? (occupations.get(p.id) ?? [])
      : [field === 'birthYear' ? yearOf(p.birthDate) : field === 'deathYear' ? yearOf(p.deathDate) : p[field]]
  return values.filter((v): v is string => !!v)
}

/** Parts of a value are found without the right accents or capitals, as in every other
 *  search. "Equals" minds the accents: it tells spellings apart. */
const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()

function matches(values: readonly string[], { operator, value }: QueryRule): boolean {
  const asked = value.trim()
  const some = (test: (value: string) => boolean): boolean => values.some(test)
  switch (operator) {
    case 'isEmpty':
      return !values.length
    case 'notEmpty':
      return values.length > 0
    case 'contains':
      return some((v) => plain(v).includes(plain(asked)))
    case 'startsWith':
      return some((v) => plain(v).startsWith(plain(asked)))
    case 'equals':
      return some((v) => v.toLowerCase() === asked.toLowerCase())
    case 'lt':
      return some((v) => Number(v) < Number(asked))
    case 'gt':
      return some((v) => Number(v) > Number(asked))
    // What is not known contains nothing; but whether it differs is not known either.
    case 'notContains':
      return !some((v) => plain(v).includes(plain(asked)))
    case 'notEquals':
      return values.length > 0 && !some((v) => v.toLowerCase() === asked.toLowerCase())
  }
}

/** The people for whom all of the rules hold, or any of them. */
export function runPersonQuery({ combinator, rules }: PersonQuery): Person[] {
  const asked = rules.filter(isComplete)
  if (!asked.length) return []
  const occupations = new Map<string, string[]>()
  for (const { personId, title } of Occupations.all())
    if (title) occupations.set(personId, [...(occupations.get(personId) ?? []), title])
  return People.list().filter((p) => {
    const holds = (rule: QueryRule): boolean => matches(valuesOf(p, rule.field, occupations), rule)
    return combinator === 'AND' ? asked.every(holds) : asked.some(holds)
  })
}
