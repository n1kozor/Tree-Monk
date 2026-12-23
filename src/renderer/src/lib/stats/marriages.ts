import { isWeddingAge, type FamilyRow } from '@/lib/familyStats'
import { periodIndex, periodsBetween, type Period } from './groups'
import { COHORT_STEPS } from './lives'
import { median } from './numbers'

/** The weddings of one stretch of time. */
export interface MarriageCohort {
  period: Period
  /** The couples, where the age of at least one of the two is known. */
  ids: string[]
  /** Median ages on the wedding day; null when too few are known. */
  husband: number | null
  wife: number | null
}

/** Half of the husbands and half of the wives were married by these ages. */
export const medianWeddingAges = (rows: readonly FamilyRow[]): Pick<MarriageCohort, 'husband' | 'wife'> => ({
  husband: median(rows.map((r) => r.husbandAge).filter(isWeddingAge)),
  wife: median(rows.map((r) => r.wifeAge).filter(isWeddingAge))
})

/** How old people were when they married, by the time of the wedding. */
export function marriageAges(rows: readonly FamilyRow[], steps: readonly number[] = COHORT_STEPS): MarriageCohort[] {
  const known = rows.filter(
    (r): r is FamilyRow & { marriageYear: number } =>
      r.marriageYear != null && (isWeddingAge(r.husbandAge) || isWeddingAge(r.wifeAge))
  )
  if (!known.length) return []
  const years = known.map((r) => r.marriageYear)
  const periods = periodsBetween(Math.min(...years), Math.max(...years), Infinity, steps)
  const couples: FamilyRow[][] = periods.map(() => [])
  for (const r of known) couples[periodIndex(periods, r.marriageYear)].push(r)
  return periods.map((period, i) => ({ period, ids: couples[i].map((r) => r.family.id), ...medianWeddingAges(couples[i]) }))
}
