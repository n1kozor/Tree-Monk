import { describe, expect, it } from 'vitest'
import { dateWords, periodWords } from '../dateWords'

describe('dateWords', () => {
  it('reads a date out as precisely as it is known', () => {
    expect(dateWords('1959-05-02', 'hu')).toBe('1959. május 2.')
    expect(dateWords('1959-05', 'de')).toBe('Mai 1959')
    expect(dateWords('1959', 'ru')).toBe('1959')
    expect(dateWords('1790-07-01', 'fr')).toBe('1er juillet 1790')
    expect(dateWords(null, 'hu')).toBe('')
  })

  it('says what is not certain', () => {
    expect(dateWords('ABT 1850', 'hu')).toBe('kb. 1850')
    expect(dateWords('BEF 1850-03-05', 'de')).toBe('vor dem 5. März 1850')
    expect(dateWords('BEF 1850', 'de')).toBe('vor 1850')
    expect(dateWords('BET 1850 AND 1860', 'en')).toBe('between 1850 and 1860')
    expect(dateWords('BEF 1850-03', 'pl')).toBe('przed 03.1850')
  })

  it('has its own words for what was imported in another language', () => {
    expect(dateWords('about 1850', 'hu')).toBe('kb. 1850')
    expect(dateWords('1850 körül', 'de')).toBe('um 1850')
    expect(dateWords('before 12 October 1850', 'fr')).toBe('avant le 12 octobre 1850')
    expect(dateWords('között 1850 to 1860', 'en')).toBe('between 1850 and 1860')
    expect(dateWords('ca. 11 FEB 1700 (J)', 'en')).toBe('about 11 February 1700 (J)')
  })

  it('keeps what it cannot read as it was typed', () => {
    expect(dateWords('Szent Mihály napja', 'hu')).toBe('Szent Mihály napja')
    expect(dateWords('1901-02-31', 'hu')).toBe('1901-02-31')
  })

  it('marks a Julian date', () => {
    expect(dateWords('1700-02-11 (J)', 'en')).toBe('11 February 1700 (J)')
  })
})

describe('periodWords', () => {
  it('joins the two ends, or writes the only one there is', () => {
    expect(periodWords('1901', '1920', 'hu')).toBe('1901–1920')
    expect(periodWords('1901-02', '1920', 'en')).toBe('February 1901 – 1920')
    expect(periodWords('1901', null, 'hu')).toBe('1901')
    expect(periodWords(null, '1920', 'hu')).toBe('–1920')
    expect(periodWords(null, null, 'hu')).toBe('')
  })
})
