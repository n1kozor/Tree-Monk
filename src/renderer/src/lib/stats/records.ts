import { birthYearOf, isMarriageLength, type FamilyRow } from '@/lib/familyStats'
import { isBirthLink } from '@/lib/parentLinks'
import { LONGEST_LIFE, type Facts } from './facts'

export type RecordKey =
  | 'earliestBirth'
  | 'latestBirth'
  | 'longestLife'
  | 'mostChildren'
  | 'youngestParent'
  | 'oldestParent'
  | 'longestMarriage'
  | 'widestAgeGap'

/** One extreme and everyone who holds it. */
export interface RecordEntry<K extends string = RecordKey> {
  key: K
  /** A year for the two births, a count for `mostChildren`, else years. */
  value: number
  /** Person ids — one each, or a couple — or family ids. Several on a tie. */
  holders: string[][]
}

export type Candidate = [value: number, ...holder: string[]]

/** The highest (or lowest) value and all who share it. */
export function extreme<K extends string>(
  key: K,
  candidates: readonly Candidate[],
  which: 'highest' | 'lowest' = 'highest'
): RecordEntry<K>[] {
  if (!candidates.length) return []
  const values = candidates.map(([v]) => v)
  const value = values.reduce((a, b) => (which === 'lowest' ? Math.min(a, b) : Math.max(a, b)))
  // A parent of twins would hold the same record twice.
  const holders = new Map(
    candidates.filter(([v]) => v === value).map(([, ...holder]) => [holder.join(' '), holder] as const)
  )
  return [{ key, value, holders: [...holders.values()] }]
}

/** Outside these limits it is a typing error (the data check lists it). */
const isParentAge = (age: number): boolean => age >= 13 && age <= 75

/** The tree's extremes. `rows` are the families of the people in `facts`. */
export function records(facts: readonly Facts[], rows: readonly FamilyRow[]): RecordEntry[] {
  const births: Candidate[] = []
  const lives: Candidate[] = []
  const birthYears = new Map<string, number | null>()
  for (const f of facts) {
    birthYears.set(f.id, f.birthYear)
    if (f.birthYear != null) births.push([f.birthYear, f.id])
    if (f.age != null && f.age <= LONGEST_LIFE) lives.push([f.age, f.id])
  }

  const children = new Map<string, Set<string>>()
  const parentAges: Candidate[] = []
  const marriages: Candidate[] = []
  const ageGaps: Candidate[] = []
  for (const r of rows) {
    for (const side of ['father', 'mother'] as const) {
      const parent = side === 'father' ? r.husband : r.wife
      if (!parent || !birthYears.has(parent.id)) continue
      const own = r.children.filter((c) => isBirthLink(r.family.childRelations?.[c.id]?.[side]))
      children.set(parent.id, new Set([...(children.get(parent.id) ?? []), ...own.map((c) => c.id)]))
      const born = birthYears.get(parent.id)
      for (const c of own) {
        const year = birthYearOf(c)
        if (born != null && year != null && isParentAge(year - born)) parentAges.push([year - born, parent.id])
      }
    }
    if (!r.husband || !r.wife) continue
    if (isMarriageLength(r.durationYears) && r.durationYears > 0) {
      marriages.push([r.durationYears, r.husband.id, r.wife.id])
    }
    if (r.ageGap) ageGaps.push([Math.abs(r.ageGap), r.husband.id, r.wife.id])
  }

  return [
    ...extreme('earliestBirth', births, 'lowest'),
    ...extreme('latestBirth', births),
    ...extreme('longestLife', lives),
    ...extreme(
      'mostChildren',
      [...children].filter(([, own]) => own.size > 0).map(([id, own]) => [own.size, id])
    ),
    ...extreme('youngestParent', parentAges, 'lowest'),
    ...extreme('oldestParent', parentAges),
    ...extreme('longestMarriage', marriages),
    ...extreme('widestAgeGap', ageGaps)
  ]
}
