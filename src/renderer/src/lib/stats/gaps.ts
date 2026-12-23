import type { FamilyRow } from '@/lib/familyStats'
import { DEFAULT_QUALITY_WEIGHTS, type QualityField, type QualityWeights } from '@/lib/completeness'
import type { Facts } from './facts'

/** What the records do not say yet: per fact, who should have it and who
 *  does not. */

export type GapField =
  | 'name'
  | 'sex'
  | 'birthDate'
  | 'birthPlace'
  | 'deathDate'
  | 'deathPlace'
  | 'marriageDate'
  | 'marriagePlace'
  | 'occupation'
  | 'photo'
  | 'source'

export interface Gap {
  field: GapField
  /** Whether the lists are of people or families. */
  of: 'people' | 'families'
  /** Those who should have it, and those of them who do not. */
  due: string[]
  missing: string[]
}

export interface GapsOptions {
  /** The user's weights for a complete record; 0 means "does not matter". */
  weights?: QualityWeights
  /** People with a source or a document behind them; leave out when unknown. */
  sourced?: ReadonlySet<string>
}

const hasDied = (f: Facts): boolean => f.status !== 'living'

/**
 * The gaps in reading order: birth, death, marriage, then the rest of a life
 * and what backs it up. Facts nobody here should have, or the user does not
 * care about, are left out.
 */
export function gaps(facts: readonly Facts[], rows: readonly FamilyRow[], opts: GapsOptions = {}): Gap[] {
  const weights = opts.weights ?? DEFAULT_QUALITY_WEIGHTS
  const out: Gap[] = []

  const people = (
    field: GapField,
    has: (f: Facts) => boolean,
    { weight, due = facts }: { weight?: QualityField; due?: readonly Facts[] } = {}
  ): void => {
    if (!due.length || (weight && !(weights[weight] > 0))) return
    out.push({ field, of: 'people', due: due.map((f) => f.id), missing: due.filter((f) => !has(f)).map((f) => f.id) })
  }
  // Couples recorded as married only: a partnership has no wedding to date.
  const couples = rows.filter((r) => r.kind === 'married' && r.husband && r.wife)
  const marriages = (field: GapField, has: (r: FamilyRow) => boolean): void => {
    if (!couples.length) return
    out.push({
      field,
      of: 'families',
      due: couples.map((r) => r.family.id),
      missing: couples.filter((r) => !has(r)).map((r) => r.family.id)
    })
  }

  const dead = facts.filter(hasDied)
  people('name', (f) => !!(f.person.givenName.trim() || f.person.surname.trim()), { weight: 'name' })
  people('sex', (f) => f.person.sex !== 'U', { weight: 'sex' })
  people('birthDate', (f) => !!f.person.birthDate, { weight: 'birthDate' })
  people('birthPlace', (f) => !!f.birthPlace, { weight: 'birthPlace' })
  people('deathDate', (f) => !!f.person.deathDate, { weight: 'death', due: dead })
  people('deathPlace', (f) => !!f.deathPlace, { weight: 'death', due: dead })
  marriages('marriageDate', (r) => !!r.marriageDate)
  marriages('marriagePlace', (r) => !!r.marriagePlace)
  people('occupation', (f) => f.occupations.length > 0, { weight: 'occupation' })
  people('photo', (f) => !!f.person.profilePhotoId, { weight: 'photo' })
  const { sourced } = opts
  if (sourced) people('source', (f) => sourced.has(f.id))
  return out
}
