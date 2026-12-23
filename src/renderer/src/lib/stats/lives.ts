import { monthOf, type FamilyRow } from '@/lib/familyStats'
import type { Facts } from './facts'
import { periodIndex, periodsBetween, type Period } from './groups'
import { quantile } from './numbers'

/* ------------------------------------------------------------ age at death */

/** Those who lived `from`–`to` years. */
export interface AgeBand {
  from: number
  to: number
  ids: string[]
}

/** Bands of ten years; whoever grew older than ninety-nine is in one of their own.
 *  Empty bands stay: an axis that skips them puts the others in the wrong place. */
export function agesAtDeath(facts: readonly Facts[]): AgeBand[] {
  const known = facts.filter((f): f is Facts & { age: number } => f.age != null)
  const oldest = known.reduce((max, f) => Math.max(max, f.age), 0)
  const bands = Array.from({ length: oldest < 100 ? 10 : 11 }, (_, i): AgeBand => ({ from: i * 10, to: i * 10 + 9, ids: [] }))
  if (oldest > 109) bands[10].to = oldest
  for (const f of known) bands[Math.min(10, Math.floor(f.age / 10))].ids.push(f.id)
  return bands
}

/** Everyone born in one stretch of time whose age at death is known. */
export interface Cohort {
  period: Period
  ids: string[]
  /** Those who died before their fifth birthday. */
  diedYoung: string[]
  /** Median and quartiles of the age at death; null for a group too small to
   *  say anything about. */
  median: number | null
  quartiles: [number, number] | null
}

export interface Cohorts {
  rows: Cohort[]
  /** First birth year left out: those born later may still be alive, and the
   *  ones already dead would make their generation look short-lived. */
  openFrom: number | null
}

/** Years born in, at most: a generation is about twenty-five. */
export const COHORT_STEPS: readonly number[] = [25, 50, 100]
const MIN_COHORT = 5
const EARLY_CHILDHOOD = 5
/** After this many years nobody of a cohort is taken to be alive. */
const COMPLETE_AFTER = 100

export function lifespansByBirth(facts: readonly Facts[], now: number, steps: readonly number[] = COHORT_STEPS): Cohorts {
  const known = facts.filter((f): f is Facts & { birthYear: number; age: number } => f.birthYear != null && f.age != null)
  if (!known.length) return { rows: [], openFrom: null }
  const years = known.map((f) => f.birthYear)
  const all = periodsBetween(Math.min(...years), Math.max(...years), Infinity, steps)
  const periods = all.filter((p) => p.to + COMPLETE_AFTER <= now)
  const rows: Cohort[] = periods.map((period) => ({ period, ids: [], diedYoung: [], median: null, quartiles: null }))
  const ages: number[][] = periods.map(() => [])
  for (const f of known) {
    const i = periodIndex(periods, f.birthYear)
    if (i < 0) continue
    rows[i].ids.push(f.id)
    ages[i].push(f.age)
    if (f.age < EARLY_CHILDHOOD) rows[i].diedYoung.push(f.id)
  }
  rows.forEach((row, i) => {
    if (ages[i].length < MIN_COHORT) return
    const sorted = ages[i].sort((a, b) => a - b)
    row.median = Math.round(quantile(sorted, 0.5))
    row.quartiles = [Math.round(quantile(sorted, 0.25)), Math.round(quantile(sorted, 0.75))]
  })
  return { rows, openFrom: periods.length < all.length ? all[periods.length].from : null }
}

/* ------------------------------------------------------- events in the year */

export interface EventsInTime {
  periods: Period[]
  /** Person ids per period. */
  births: string[][]
  deaths: string[][]
  /** Family ids per period. */
  marriages: string[][]
}

/** Dated births, marriages and deaths along one time axis. */
export function eventsInTime(facts: readonly Facts[], rows: readonly FamilyRow[], maxPeriods = 40): EventsInTime {
  let first = Infinity
  let last = -Infinity
  const see = (y: number | null): void => {
    if (y == null) return
    if (y < first) first = y
    if (y > last) last = y
  }
  for (const f of facts) {
    see(f.birthYear)
    see(f.deathYear)
  }
  for (const r of rows) see(r.marriageYear)
  if (first === Infinity) return { periods: [], births: [], deaths: [], marriages: [] }

  const periods = periodsBetween(first, last, maxPeriods)
  const empty = (): string[][] => periods.map(() => [])
  const out: EventsInTime = { periods, births: empty(), deaths: empty(), marriages: empty() }
  for (const f of facts) {
    if (f.birthYear != null) out.births[periodIndex(periods, f.birthYear)].push(f.id)
    if (f.deathYear != null) out.deaths[periodIndex(periods, f.deathYear)].push(f.id)
  }
  for (const r of rows) if (r.marriageYear != null) out.marriages[periodIndex(periods, r.marriageYear)].push(r.family.id)
  return out
}

/** Twelve lists each, January first. Person ids; family ids for marriages. */
export interface EventsByMonth {
  births: string[][]
  marriages: string[][]
  deaths: string[][]
}

export function eventsByMonth(facts: readonly Facts[], rows: readonly FamilyRow[]): EventsByMonth {
  const empty = (): string[][] => Array.from({ length: 12 }, () => [])
  const out: EventsByMonth = { births: empty(), marriages: empty(), deaths: empty() }
  for (const f of facts) {
    if (f.birthMonth) out.births[f.birthMonth - 1].push(f.id)
    if (f.deathMonth) out.deaths[f.deathMonth - 1].push(f.id)
  }
  for (const r of rows) {
    const m = monthOf(r.marriageDate)
    if (m) out.marriages[m - 1].push(r.family.id)
  }
  return out
}
