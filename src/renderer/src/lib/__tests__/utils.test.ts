import { describe, it, expect } from 'vitest'
import { lifeYears, yearOf } from '@/lib/utils'

describe('yearOf', () => {
  it('extracts the first 4-digit year from a free-form date', () => {
    expect(yearOf('1893. június 26.')).toBe('1893')
    expect(yearOf('26 Jun 1918')).toBe('1918')
  })

  it('returns an empty string when there is no usable year', () => {
    expect(yearOf(null)).toBe('')
    expect(yearOf('')).toBe('')
    expect(yearOf('unknown')).toBe('')
  })
})

describe('lifeYears', () => {
  const nobody = { birthDate: null, deathDate: null }

  it('says as much as is known', () => {
    expect(lifeYears({ birthDate: '1820-03-01', deathDate: '1890' })).toBe('1820–1890')
    expect(lifeYears({ ...nobody, birthDate: '1820', deceased: true })).toBe('1820–?')
    expect(lifeYears({ ...nobody, birthDate: '1959' })).toBe('*\u00a01959')
    expect(lifeYears({ ...nobody, deathDate: '1890' })).toBe('†\u00a01890')
    expect(lifeYears({ ...nobody, deceased: true })).toBe('†')
    expect(lifeYears(nobody)).toBe('')
  })

  it('takes the christening for the birth', () => {
    expect(lifeYears({ ...nobody, christeningDate: '1820-03-02', deathDate: '1821' })).toBe('1820–1821')
  })
})
