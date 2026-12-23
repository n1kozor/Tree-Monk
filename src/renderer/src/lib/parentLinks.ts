import type { Family } from '@shared/types'

/**
 * What a child → parent link stands for. One place, so "blood relative" means
 * the same thing in the statistics, the ancestor-collapse finder and the charts.
 */

/** '' / null / 'birth' all mean a biological link (the UI stores '' as birth). */
export const isBirthLink = (rel: string | null | undefined): boolean => !rel || rel === 'birth'

/** A line of descent: by birth, or by adoption — which creates one in law.
 *  A step- or foster parent raises the child but never becomes an ancestor. */
export const isLineLink = (rel: string | null | undefined): boolean => isBirthLink(rel) || rel === 'adopted'

/** Whether the child was born to BOTH partners of this family. */
export const isBirthChild = (family: Family, childId: string): boolean => {
  const rel = family.childRelations?.[childId]
  return isBirthLink(rel?.father) && isBirthLink(rel?.mother)
}
