import { describe, it, expect } from 'vitest'
import { personScore } from '@/lib/personSearch'
import { fullName } from '@/lib/utils'
import type { Person } from '@shared/types'

const person = (p: Partial<Person>): Person => ({
  id: '1', gedcomId: null, fsId: null, givenName: '', surname: '', sex: 'U',
  birthDate: null, birthPlace: null, deathDate: null, deathPlace: null, deceased: false, illegitimate: false, verified: false,
  callName: null, patronymic: null, namePrefix: null, nameSuffix: null, stillborn: false, isPrivate: false,
  burialDate: null, burialPlace: null, christeningDate: null, christeningPlace: null,
  religion: null, birthNote: null, deathNote: null, christeningNote: null, burialNote: null, occupation: null, notes: null, profilePhotoId: null, profilePhotoCrop: null,
  createdAt: '', updatedAt: '', ...p
})

const ivan = person({ givenName: 'Иван', patronymic: 'Петрович', surname: 'Иванов' })

describe('patronymic in names and search', () => {
  it('the full name carries the patronymic after the given name', () => {
    expect(fullName(ivan)).toContain('Иван Петрович')
    expect(fullName(ivan)).toContain('Иванов')
  })

  it('finds a person by the patronymic, alone or with the other parts', () => {
    expect(personScore(ivan, [], 'Петрович')).toBeGreaterThan(0)
    expect(personScore(ivan, [], 'Иван Петрович Иванов')).toBeGreaterThan(0)
    expect(personScore(ivan, [], 'Иванов Иван Петрович')).toBeGreaterThan(0)
  })

  it('an exact (quoted) search sees the patronymic too', () => {
    expect(personScore(ivan, [], '"Иван Петрович"')).toBeGreaterThan(0)
    expect(personScore(ivan, [], '"Иванов Иван Петрович"')).toBeGreaterThan(0)
  })

  it('does not change anything for people without a patronymic', () => {
    const jozsef = person({ givenName: 'József', surname: 'Nagy' })
    expect(personScore(jozsef, [], 'Petrovich')).toBe(0)
    expect(personScore(jozsef, [], 'Nagy József')).toBeGreaterThan(0)
  })
})
