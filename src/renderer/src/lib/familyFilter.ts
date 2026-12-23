import { dateSortKey } from '@shared/dates'
import type { FamilyKind, FamilyRow } from './familyStats'
import { norm } from './nameMatch'
import { personScore } from './personSearch'
import { fullName } from './utils'

export const FAMILY_TRAITS = ['related', 'divorced', 'remarriage', 'noDate', 'noPlace', 'oneSpouse'] as const
export type FamilyTrait = (typeof FAMILY_TRAITS)[number]

export interface FamilyFilter {
  kind: '' | FamilyKind
  kids: '' | 'with' | 'without'
  /** Years of the wedding, as typed. */
  from: string
  to: string
  /** Part of the place of the wedding. */
  place: string
  /** Every family shown has all of these. */
  traits: readonly FamilyTrait[]
}

export const NO_FAMILY_FILTER: FamilyFilter = { kind: '', kids: '', from: '', to: '', place: '', traits: [] }

export const FAMILY_SORTS = ['marriageAsc', 'marriageDesc', 'children', 'duration', 'name'] as const
export type FamilySort = (typeof FAMILY_SORTS)[number]

/** `related` are the families whose couple has a common ancestor. */
const HAS: Record<FamilyTrait, (row: FamilyRow, related: ReadonlyMap<string, unknown>) => boolean> = {
  related: (row, related) => related.has(row.family.id),
  divorced: (row) => row.divorced,
  remarriage: (row) => row.remarriage,
  noDate: (row) => !row.marriageDate,
  noPlace: (row) => !row.marriagePlace,
  oneSpouse: (row) => !row.husband || !row.wife
}

/** The families the filter lets through, in the order they came. */
export function filterFamilies(
  rows: readonly FamilyRow[],
  filter: FamilyFilter,
  related: ReadonlyMap<string, unknown>
): FamilyRow[] {
  const from = parseInt(filter.from, 10)
  const to = parseInt(filter.to, 10)
  const place = norm(filter.place)
  return rows.filter((row) => {
    if (filter.kind && row.kind !== filter.kind) return false
    if (filter.kids && (filter.kids === 'with') !== row.children.length > 0) return false
    if (!Number.isNaN(from) || !Number.isNaN(to)) {
      const year = row.marriageYear
      if (year == null || year < from || year > to) return false
    }
    if (place && !norm(row.marriagePlace ?? '').includes(place)) return false
    return filter.traits.every((trait) => HAS[trait](row, related))
  })
}

/** Those a search finds: by the couple first, then by a child, then by the place of
 *  the wedding. */
export function searchFamilies(
  rows: readonly FamilyRow[],
  query: string,
  aliases: ReadonlyMap<string, string[]>
): FamilyRow[] {
  const place = norm(query.replace(/["„“”»«]/g, ''))
  const score = (row: FamilyRow): number => {
    const of = (people: FamilyRow['children']): number =>
      Math.max(0, ...people.map((p) => personScore(p, aliases.get(p.id) ?? [], query)))
    return Math.max(
      of([row.husband, row.wife].flatMap((p) => p ?? [])),
      of(row.children) * 0.6,
      // Less than any name scores (nameScore begins at 1).
      place && norm(row.marriagePlace ?? '').includes(place) ? 0.3 : 0
    )
  }
  return rows
    .map((row) => ({ row, score: score(row) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((hit) => hit.row)
}

/** Whatever a family lacks — a date, a length, a name — puts it at the end. */
export function sortFamilies(rows: readonly FamilyRow[], sort: FamilySort, lang: string): FamilyRow[] {
  const { compare } = new Intl.Collator(lang)
  const keyed = rows.map((row) => {
    const named = row.husband ?? row.wife
    return {
      row,
      name: named ? fullName(named) : null,
      // A wedding known by its first child only goes behind those of the same year.
      wedding: row.marriageDate
        ? dateSortKey(row.marriageDate)
        : row.startYear == null
          ? null
          : row.startYear * 10000 + 9999
    }
  })
  type Keyed = (typeof keyed)[number]
  const byName = (a: Keyed, b: Keyed): number =>
    a.name == null || b.name == null ? Number(a.name == null) - Number(b.name == null) : compare(a.name, b.name)
  const byWedding = (a: Keyed, b: Keyed, direction = 1): number =>
    a.wedding == null || b.wedding == null
      ? Number(a.wedding == null) - Number(b.wedding == null) || byName(a, b)
      : (a.wedding - b.wedding) * direction || byName(a, b)
  const order: Record<FamilySort, (a: Keyed, b: Keyed) => number> = {
    name: byName,
    marriageAsc: byWedding,
    marriageDesc: (a, b) => byWedding(a, b, -1),
    children: (a, b) => b.row.children.length - a.row.children.length || byWedding(a, b),
    duration: (a, b) => (b.row.durationYears ?? -1) - (a.row.durationYears ?? -1) || byWedding(a, b)
  }
  return keyed.sort(order[sort]).map((k) => k.row)
}
