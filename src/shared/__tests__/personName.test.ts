import { describe, expect, it } from 'vitest'
import {
  displayName,
  givenWithPatronymic,
  orderedDisplayName,
  patronymicsDiffer,
  splitPatronymic
} from '../personName'

describe('givenWithPatronymic', () => {
  it('puts the patronymic right after the given name', () => {
    expect(givenWithPatronymic('Иван', 'Петрович')).toBe('Иван Петрович')
  })
  it('skips empty parts and trims', () => {
    expect(givenWithPatronymic(' Ivan ', null)).toBe('Ivan')
    expect(givenWithPatronymic('', 'Petrovich')).toBe('Petrovich')
    expect(givenWithPatronymic(undefined, '  ')).toBe('')
  })
})

describe('displayName / orderedDisplayName', () => {
  const ivan = { givenName: 'Иван', patronymic: 'Петрович', surname: 'Иванов' }
  it('given-first order', () => {
    expect(displayName(ivan)).toBe('Иван Петрович Иванов')
    expect(orderedDisplayName(ivan, false)).toBe('Иван Петрович Иванов')
  })
  it('Hungarian order keeps the patronymic after the given name', () => {
    expect(orderedDisplayName(ivan, true)).toBe('Иванов Иван Петрович')
  })
  it('is unchanged for people without a patronymic', () => {
    expect(displayName({ givenName: 'József', surname: 'Nagy' })).toBe('József Nagy')
    expect(orderedDisplayName({ givenName: 'József', surname: 'Nagy', patronymic: null }, true)).toBe('Nagy József')
    expect(displayName({ givenName: '', surname: '' })).toBe('')
  })
})

describe('splitPatronymic', () => {
  it('peels the patronymic off the end of the given-name part', () => {
    expect(splitPatronymic('Иван Петрович', 'Петрович')).toBe('Иван')
    expect(splitPatronymic('Anna Maria Ivanovna', 'Ivanovna')).toBe('Anna Maria')
  })
  it('leaves a given part that does not end with it', () => {
    expect(splitPatronymic('Иван', 'Петрович')).toBe('Иван')
    // Only a whole word counts: "Ivanovich" must not lose its tail to "vich".
    expect(splitPatronymic('Ivanovich', 'vich')).toBe('Ivanovich')
  })
  it('handles a person known only by the patronymic', () => {
    expect(splitPatronymic('Петрович', 'Петрович')).toBe('')
  })
  it('without a patronymic the given part is only trimmed', () => {
    expect(splitPatronymic(' Иван ', null)).toBe('Иван')
  })
})

describe('patronymicsDiffer', () => {
  it('different fathers → different', () => {
    expect(patronymicsDiffer('Петрович', 'Сергеевич')).toBe(true)
  })
  it('same patronymic, case or accents aside → not different', () => {
    expect(patronymicsDiffer('Petrovich', 'petrovich')).toBe(false)
    expect(patronymicsDiffer('Petrovič', 'Petrovic')).toBe(false)
  })
  it('a missing patronymic never makes two people different', () => {
    expect(patronymicsDiffer('Петрович', null)).toBe(false)
    expect(patronymicsDiffer('', 'Петрович')).toBe(false)
  })
})
