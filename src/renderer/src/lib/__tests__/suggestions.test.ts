import { describe, expect, it } from 'vitest'
import type { Alias, Family, Person } from '@shared/types'
import {
  foldText,
  givenTokens,
  matchSuggestions,
  splitLastWord,
  suggestionEntries,
  suggestionValues,
  tally
} from '../suggestions'

const person = (p: Partial<Person>): Person => ({ givenName: '', surname: '', ...p }) as Person

const people = [
  person({ surname: 'Kovács', givenName: 'János István', birthPlace: 'Mátraderecske', callName: 'Pista' }),
  person({ surname: 'Kovács', givenName: 'Anna', deathPlace: 'Budapest, Pest megye' }),
  person({ surname: 'Kovacs', givenName: '(Jani)', birthPlace: 'Mátraderecske' }),
  person({ surname: 'Gőz', givenName: 'István', patronymic: 'Petrovics', burialPlace: 'Recsk' }),
  person({ surname: '?', givenName: 'N.N.', christeningPlace: '-' }),
  person({ surname: 'N.N.', givenName: '' })
]
const families = [{ marriagePlace: 'Recsk' } as Family]
const aliases = [{ givenName: 'Johanna', surname: 'Kis' } as Alias]
const src = { people, families, aliases }

describe('suggestion sources', () => {
  it('folds accents and case', () => {
    expect(foldText('Gőz Kovács Łukasz')).toBe('goz kovacs lukasz')
  })

  it('splits given names into single names, trimming brackets and quotes', () => {
    expect(givenTokens('János "Pista" (Jani)')).toEqual(['János', 'Pista', 'Jani'])
    expect(givenTokens('?')).toEqual([])
    expect(givenTokens('N.N. J. Ján. X Mária')).toEqual(['Mária'])
  })

  it('collects each kind from people, aliases and families, skipping placeholders', () => {
    expect(suggestionValues('surname', src).sort()).toEqual(['Gőz', 'Kis', 'Kovacs', 'Kovács', 'Kovács'].sort())
    expect(suggestionValues('given', src)).toEqual(
      expect.arrayContaining(['János', 'István', 'Pista', 'Anna', 'Jani', 'Johanna'])
    )
    expect(suggestionValues('given', src).some((g) => g.includes('N'))).toBe(false)
    expect(suggestionValues('patronymic', src)).toEqual(['Petrovics'])
    expect(suggestionValues('place', src).sort()).toEqual(
      ['Budapest, Pest megye', 'Mátraderecske', 'Mátraderecske', 'Recsk', 'Recsk'].sort()
    )
    expect(suggestionValues('occupation', { ...src, occupations: [{ title: 'földműves' }, { title: ' ' }] })).toEqual(['földműves'])
  })

  it('counts duplicates', () => {
    const e = tally(suggestionValues('surname', src))
    expect(e.find((x) => x.value === 'Kovács')?.count).toBe(2)
  })
})

describe('matchSuggestions', () => {
  const surnames = tally(suggestionValues('surname', src))
  const places = tally(suggestionValues('place', src))
  const given = tally(suggestionValues('given', src))

  it('matches the start, accent-insensitively, most frequent first', () => {
    expect(matchSuggestions(surnames, 'kov').map((e) => e.value)).toEqual(['Kovács', 'Kovacs'])
    expect(matchSuggestions(surnames, 'go').map((e) => e.value)).toEqual(['Gőz'])
  })

  it('also matches a later word of a place, after the start matches', () => {
    expect(matchSuggestions(places, 'pest').map((e) => e.value)).toEqual(['Budapest, Pest megye'])
    expect(matchSuggestions(places, 'b').map((e) => e.value)).toEqual(['Budapest, Pest megye'])
  })

  it('never offers back exactly what is typed, but does offer its accented spelling', () => {
    expect(matchSuggestions(surnames, 'Gőz')).toEqual([])
    expect(matchSuggestions(surnames, 'Kovacs').map((e) => e.value)).toEqual(['Kovács'])
  })

  it('drops excluded values (the names a person already has)', () => {
    expect(matchSuggestions(given, 'j', { exclude: ['János'] }).map((e) => e.value)).toEqual(['Jani', 'Johanna'])
  })

  it('returns nothing for an empty query and respects the limit', () => {
    expect(matchSuggestions(given, '  ')).toEqual([])
    expect(matchSuggestions(given, 'j', { limit: 1 })).toHaveLength(1)
  })
})

describe('helpers', () => {
  it('splits off the word being typed', () => {
    expect(splitLastWord('János Ist')).toEqual({ head: 'János ', tail: 'Ist' })
    expect(splitLastWord('Ist')).toEqual({ head: '', tail: 'Ist' })
    expect(splitLastWord('János ')).toEqual({ head: 'János ', tail: '' })
    expect(splitLastWord('')).toEqual({ head: '', tail: '' })
  })

  it('caches per tree snapshot and rebuilds when the tree changes', () => {
    const a = suggestionEntries('surname', src)
    expect(suggestionEntries('surname', src)).toBe(a)
    const changed = { ...src, people: [...people, person({ surname: 'Nagy' })] }
    expect(suggestionEntries('surname', changed).map((e) => e.value)).toContain('Nagy')
  })
})
