import type { Person } from '@shared/types'
import { birthYearOf } from './familyStats'
import { norm } from './nameMatch'
import { personScore } from './personSearch'
import { fullName } from './utils'

/** The gaps the people list can be narrowed down to. */
export const MISSING_FACTS = ['birthDate', 'birthPlace', 'deathDate', 'deathPlace', 'parents', 'photo'] as const
export type MissingFact = (typeof MISSING_FACTS)[number]

export interface PeopleFilter {
  sex: '' | 'M' | 'F'
  /** Years of birth, as typed. */
  from: string
  to: string
  /** Part of the place of birth or death. */
  place: string
  /** Everyone shown lacks all of these. */
  missing: readonly MissingFact[]
  verified: '' | 'yes' | 'no'
}

export const NO_FILTER: PeopleFilter = { sex: '', from: '', to: '', place: '', missing: [], verified: '' }

export type PeopleSort = 'name' | 'birthAsc' | 'birthDesc'

const isDead = (p: Person): boolean => p.deceased || !!p.deathDate

const LACKS: Record<MissingFact, (p: Person, hasParents: ReadonlySet<string>) => boolean> = {
  birthDate: (p) => !p.birthDate,
  birthPlace: (p) => !p.birthPlace,
  // That a living person has no date of death is no gap.
  deathDate: (p) => isDead(p) && !p.deathDate,
  deathPlace: (p) => isDead(p) && !p.deathPlace,
  parents: (p, hasParents) => !hasParents.has(p.id),
  photo: (p) => !p.profilePhotoId
}

/** Everyone the filter lets through, in the order they came. */
export function filterPeople(
  people: readonly Person[],
  filter: PeopleFilter,
  hasParents: ReadonlySet<string>
): Person[] {
  const from = parseInt(filter.from, 10)
  const to = parseInt(filter.to, 10)
  const place = norm(filter.place)
  return people.filter((p) => {
    if (filter.sex && p.sex !== filter.sex) return false
    if (filter.verified && p.verified !== (filter.verified === 'yes')) return false
    if (!Number.isNaN(from) || !Number.isNaN(to)) {
      const born = birthYearOf(p)
      if (born == null || born < from || born > to) return false
    }
    if (place && ![p.birthPlace, p.deathPlace].some((at) => at && norm(at).includes(place))) return false
    return filter.missing.every((fact) => LACKS[fact](p, hasParents))
  })
}

/** Those a search finds, the best match first. */
export function searchPeople(
  people: readonly Person[],
  query: string,
  aliases: ReadonlyMap<string, string[]>
): Person[] {
  return people
    .map((person) => ({ person, score: personScore(person, aliases.get(person.id) ?? [], query) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((hit) => hit.person)
}

/** Whose year of birth is unknown comes last in either direction. */
export function sortPeople(people: readonly Person[], sort: PeopleSort, lang: string): Person[] {
  const { compare } = new Intl.Collator(lang)
  const rows = people.map((person) => ({ person, name: fullName(person), born: birthYearOf(person) }))
  const direction = sort === 'birthDesc' ? -1 : 1
  rows.sort((a, b) => {
    if (sort !== 'name' && a.born !== b.born) {
      if (a.born == null) return 1
      if (b.born == null) return -1
      return (a.born - b.born) * direction
    }
    return compare(a.name, b.name)
  })
  return rows.map((row) => row.person)
}
