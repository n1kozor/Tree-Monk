import type { Family, Occupation, Person } from '@shared/types'
import { ageAt } from '@shared/dates'
import { birthYearOf, monthOf, yearNum } from '@/lib/familyStats'
import { isBirthLink } from '@/lib/parentLinks'

/**
 * What the statistics know about one person, worked out once and shared by
 * every chart — so "born in 1850" means the same thing in all of them.
 */

/** Past this age, someone with no recorded death is taken to have died, and a
 *  recorded life is doubted (the data check applies the same limit). */
export const LONGEST_LIFE = 110
/** A longer life than this is not a life at all but a typing error. */
const MAX_AGE = 120
/** Nobody becomes a parent younger than this. */
const MIN_PARENT_AGE = 13

/** `presumed`: no death on record, but born too long ago to be alive. */
export type LifeStatus = 'living' | 'dead' | 'presumed'

export interface Facts {
  id: string
  person: Person
  /** Birth — or the christening, where the register kept only that. */
  birthYear: number | null
  birthMonth: number | null
  /** Death — or the burial, where only that is known. */
  deathYear: number | null
  deathMonth: number | null
  /** Whole years lived; null when a date is missing or the two contradict. */
  age: number | null
  status: LifeStatus
  /** Places under one spelling each; '' when not recorded. */
  birthPlace: string
  deathPlace: string
  occupations: string[]
}

export interface FactsOptions {
  occupations?: readonly Occupation[]
  /** Raw place text → the one spelling it is counted under. */
  canonPlace?: (raw: string) => string
  /** The current year. */
  now?: number
}

/** The month of `date`, or of `proxy` when that happened in the same year. */
function monthWithProxy(date: string | null, proxy: string | null, year: number | null): number | null {
  return monthOf(date) ?? (year != null && yearNum(proxy) === year ? monthOf(proxy) : null)
}

/**
 * The latest year someone can have been born in: their own birth year, else
 * judged by their children's. Dates the many ancestors known by name only, who
 * would otherwise count as alive today.
 */
function latestBirths(
  families: readonly Family[],
  birthYears: ReadonlyMap<string, number | null>
): (id: string) => number | null {
  const children = new Map<string, string[]>()
  for (const f of families) {
    for (const child of f.childIds) {
      const rel = f.childRelations?.[child]
      const link = (parent: string | null, how: string | null | undefined): void => {
        if (!parent || !isBirthLink(how)) return
        const list = children.get(parent)
        if (list) list.push(child)
        else children.set(parent, [child])
      }
      link(f.husbandId, rel?.father)
      link(f.wifeId, rel?.mother)
    }
  }
  const memo = new Map<string, number | null>()
  const latest = (id: string): number | null => {
    const known = birthYears.get(id)
    if (known != null) return known
    const cached = memo.get(id)
    if (cached !== undefined) return cached
    memo.set(id, null) // someone recorded as their own descendant ends here
    let bound: number | null = null
    for (const child of children.get(id) ?? []) {
      const y = latest(child)
      if (y != null && (bound == null || y - MIN_PARENT_AGE < bound)) bound = y - MIN_PARENT_AGE
    }
    memo.set(id, bound)
    return bound
  }
  return latest
}

/**
 * Facts for `people`. `families` should be the whole tree, not a scoped part of
 * it: a person's children date them even when the children are not in scope.
 */
export function buildFacts(
  people: readonly Person[],
  families: readonly Family[],
  opts: FactsOptions = {}
): Facts[] {
  const now = opts.now ?? new Date().getFullYear()
  const canon = opts.canonPlace ?? ((raw: string) => raw)
  const place = (raw: string | null): string => {
    const text = (raw ?? '').trim()
    return text ? canon(text) : ''
  }

  const jobs = new Map<string, string[]>()
  for (const o of opts.occupations ?? []) {
    const title = o.title.trim()
    if (!title) continue
    const list = jobs.get(o.personId)
    if (list) list.push(title)
    else jobs.set(o.personId, [title])
  }

  const birthYears = new Map(people.map((p) => [p.id, birthYearOf(p)]))
  const latestBirth = latestBirths(families, birthYears)

  return people.map((person) => {
    const birthYear = birthYears.get(person.id) ?? null
    const deathYear = yearNum(person.deathDate) ?? yearNum(person.burialDate)
    const years = ageAt(person.birthDate ?? person.christeningDate, person.deathDate ?? person.burialDate)
    const dead = person.deceased || !!person.deathDate || !!person.burialDate
    const bornBy = dead ? null : latestBirth(person.id)
    const legacyJob = person.occupation?.trim()
    return {
      id: person.id,
      person,
      birthYear,
      birthMonth: monthWithProxy(person.birthDate, person.christeningDate, birthYear),
      deathYear,
      deathMonth: monthWithProxy(person.deathDate, person.burialDate, deathYear),
      age: years != null && years >= 0 && years <= MAX_AGE ? years : null,
      status: dead ? 'dead' : bornBy != null && now - bornBy > LONGEST_LIFE ? 'presumed' : 'living',
      birthPlace: place(person.birthPlace),
      deathPlace: place(person.deathPlace),
      occupations: jobs.get(person.id) ?? (legacyJob ? [legacyJob] : [])
    }
  })
}
