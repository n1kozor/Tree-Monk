import { foldText, givenTokens } from '@/lib/suggestions'
import type { Facts } from './facts'
import { groupBy, type Group } from './groups'

/* ------------------------------------------------------------------- names */

export interface Surname extends Group {
  /** Birth years of its first and last bearer on record. */
  from: number | null
  to: number | null
  /** Where most of its bearers were born; '' when no birthplace is known. */
  place: string
}

const hasLetter = (s: string): boolean => /\p{L}/u.test(s)

/** "N.N." is how a register says "unknown". */
const isUnknown = (s: string): boolean => foldText(s).replace(/[^\p{L}]/gu, '') === 'nn'

export function surnames(facts: readonly Facts[]): Surname[] {
  const byId = new Map(facts.map((f) => [f.id, f]))
  return groupBy(facts, (f) => {
    const name = f.person.surname
    return hasLetter(name) && !isUnknown(name) ? [name] : []
  }).map((group) => {
    const bearers = group.ids.map((id) => byId.get(id)).filter((f): f is Facts => !!f)
    const years = bearers.map((f) => f.birthYear).filter((y): y is number => y != null)
    return {
      ...group,
      from: years.length ? Math.min(...years) : null,
      to: years.length ? Math.max(...years) : null,
      place: groupBy(bearers, (f) => [f.birthPlace])[0]?.label ?? ''
    }
  })
}

/** The name someone went by: the recorded call name when it is one of their
 *  given names, else the first of them. */
export function mainGivenName(f: Facts): string | null {
  const names = givenTokens(f.person.givenName)
  const called = foldText(f.person.callName?.trim() ?? '')
  return names.find((n) => foldText(n) === called) ?? names[0] ?? null
}

export function givenNames(facts: readonly Facts[], sex: 'M' | 'F'): Group[] {
  return groupBy(
    facts.filter((f) => f.person.sex === sex),
    (f) => {
      const name = mainGivenName(f)
      return name ? [name] : []
    }
  )
}

/* ------------------------------------------------------------------ places */

export const birthPlaces = (facts: readonly Facts[]): Group[] => groupBy(facts, (f) => [f.birthPlace])
export const deathPlaces = (facts: readonly Facts[]): Group[] => groupBy(facts, (f) => [f.deathPlace])

export interface Move extends Group {
  from: string
  to: string
}

/** People who died somewhere else than they were born, by route. */
export function moves(facts: readonly Facts[]): Move[] {
  const byId = new Map(facts.map((f) => [f.id, f]))
  return groupBy(facts, (f) =>
    f.birthPlace && f.deathPlace && f.birthPlace !== f.deathPlace ? [`${f.birthPlace} → ${f.deathPlace}`] : []
  ).map((route) => {
    const one = byId.get(route.ids[0])
    return { ...route, from: one?.birthPlace ?? '', to: one?.deathPlace ?? '' }
  })
}

/* ------------------------------------------------------ work and religion */

export const occupations = (facts: readonly Facts[]): Group[] => groupBy(facts, (f) => f.occupations)
export const religions = (facts: readonly Facts[]): Group[] => groupBy(facts, (f) => [f.person.religion ?? ''])
