import type { Person } from '@shared/types'
import { givenWithPatronymic } from '@shared/personName'
import { norm } from './nameMatch'
import { filterPeople, NO_FILTER, type PeopleFilter } from './peopleFilter'

/** Whom to light up in the tree. */
export interface TreeFilter extends Pick<PeopleFilter, 'sex' | 'from' | 'to' | 'place'> {
  surname: string
  given: string
  occupation: string
}

export const NO_TREE_FILTER: TreeFilter = {
  surname: '',
  given: '',
  place: '',
  from: '',
  to: '',
  sex: '',
  occupation: ''
}

/** The ids it finds; undefined while nothing is asked for. Accents and capitals do
 *  not matter, and a part of a word is enough. */
export function matchTreeFilter(people: readonly Person[], filter: TreeFilter): Set<string> | undefined {
  if (!Object.values(filter).some((value) => value.trim())) return undefined
  const surname = norm(filter.surname)
  const given = norm(filter.given)
  const occupation = norm(filter.occupation)
  const { sex, from, to, place } = filter
  return new Set(
    filterPeople(people, { ...NO_FILTER, sex, from, to, place }, new Set())
      .filter(
        (p) =>
          norm(p.surname).includes(surname) &&
          norm(givenWithPatronymic(p.givenName, p.patronymic)).includes(given) &&
          norm(p.occupation ?? '').includes(occupation)
      )
      .map((p) => p.id)
  )
}
