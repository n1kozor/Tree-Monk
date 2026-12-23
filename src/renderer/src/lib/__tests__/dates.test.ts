import { describe, it, expect } from 'vitest'
import { maskDateTyping, ageAt, formatDisplayDate, fromDisplayFormat, normalizeDate, readDate } from '@shared/dates'

describe('maskDateTyping', () => {
  it('inserts ISO separators as digits are typed', () => {
    expect(maskDateTyping('2022')).toBe('2022')
    expect(maskDateTyping('202203')).toBe('2022-03')
    expect(maskDateTyping('20220112')).toBe('2022-01-12')
  })

  it('keeps formatting stable as more digits arrive past an existing dash', () => {
    expect(maskDateTyping('2022-0')).toBe('2022-0')
    expect(maskDateTyping('2022-011')).toBe('2022-01-1')
    expect(maskDateTyping('2022-01-12')).toBe('2022-01-12')
  })

  it('ignores extra digits beyond a full date', () => {
    expect(maskDateTyping('2022011299')).toBe('2022-01-12')
  })

  it('leaves dotted/slashed or textual input untouched for normalizeDate', () => {
    expect(maskDateTyping('12.01.2022')).toBe('12.01.2022')
    expect(maskDateTyping('03/1850')).toBe('03/1850')
    expect(maskDateTyping('abt 1850')).toBe('abt 1850')
  })

  it('the masked value still normalizes correctly', () => {
    expect(normalizeDate(maskDateTyping('20220112'))).toBe('2022-01-12')
  })
})

describe('normalizeDate', () => {
  it.each([
    // A dot after each number, with and without spaces, as people write in Hungarian.
    ['1850. 03. 12.', '1850-03-12'],
    ['1850.03.12.', '1850-03-12'],
    ['1850. 3. 7', '1850-03-07'],
    ['1850.03.', '1850-03'],
    ['1850.', '1850'],
    ['1885. január 12.', '1885-01-12'],
    ['12.03.1850.', '1850-03-12'],
    ['1850 r.', '1850'],
    ['12 JAN 1906', '1906-01-12']
  ])('reads %s', (typed, stored) => expect(normalizeDate(typed)).toBe(stored))

  it.each([
    ['about 1850', 'ABT 1850'],
    ['abt. 1850', 'ABT 1850'],
    ['approximately 1850', 'ABT 1850'],
    ['~1850', 'ABT 1850'],
    ['kb. 1850', 'ABT 1850'],
    ['kb1850', 'ABT 1850'],
    ['1850 körül', 'ABT 1850'],
    ['1850. körüli', 'ABT 1850'],
    ['um 1850', 'ABT 1850'],
    ['około 1850 r.', 'ABT 1850'],
    // The whole word, not "bef" and then "ore 1850".
    ['before 1850', 'BEF 1850'],
    ['bef 1850', 'BEF 1850'],
    ['Bef. 12 Mar 1850', 'BEF 1850-03-12'],
    ['1850 előtt', 'BEF 1850'],
    ['1850 elott', 'BEF 1850'],
    ['vor 1850', 'BEF 1850'],
    ['przed 1850', 'BEF 1850'],
    ['after 1850', 'AFT 1850'],
    ['aft. 1850', 'AFT 1850'],
    ['1850 után', 'AFT 1850'],
    ['1850 utan', 'AFT 1850'],
    ['nach 1850', 'AFT 1850'],
    ['po 1850', 'AFT 1850'],
    ['between 1850 and 1860', 'BET 1850 AND 1860'],
    ['1850 és 1860 között', 'BET 1850 AND 1860'],
    ['között 1850 to 1860', 'BET 1850 AND 1860']
  ])('reads %s as %s', (typed, stored) => expect(normalizeDate(typed)).toBe(stored))

  it.each(['befana 1850', 'afterwards 1850', 'pope 1850', 'Szent György napján', '1850 (?)', '1850. 13. 45.', 'Q2 1812'])(
    'leaves %s as it is',
    (typed) => expect(normalizeDate(typed)).toBe(typed)
  )

  it('gives the same again for what it has once stored', () => {
    for (const stored of ['1850', '1850-03', '1850-03-12', 'ABT 1850', 'BEF 1850-03-12', 'BET 1850 AND 1860', '1700-02-11 (J)', '1699/1700'])
      expect(normalizeDate(stored)).toBe(stored)
  })
})

describe('readDate', () => {
  it('finds the qualifier in any language', () => {
    expect(readDate('about 1850')).toEqual({ qual: 'ABT', core: '1850', end: null })
    expect(readDate('1850 előtt')).toEqual({ qual: 'BEF', core: '1850', end: null })
    expect(readDate('BET 3 MAR 1850 AND 1860')).toEqual({ qual: 'BET', core: '1850-03-03', end: '1860' })
    expect(readDate('12 JAN 1906')).toEqual({ qual: null, core: '1906-01-12', end: null })
    expect(readDate(null)).toEqual({ qual: null, core: '', end: null })
  })

  it('takes nothing for a qualifier that has no date after it', () => {
    expect(readDate('before the war')).toEqual({ qual: null, core: 'before the war', end: null })
  })
})

describe('formatDisplayDate', () => {
  it('says the same thing the same way, however it was imported', () => {
    for (const raw of ['ABT 1850', 'about 1850', '1850 körül', 'um 1850', 'Kb. 1850'])
      expect(formatDisplayDate(raw, 'iso', 'hu')).toBe('kb. 1850')
    expect(formatDisplayDate('1850 körül', 'iso', 'de')).toBe('um 1850')
    expect(formatDisplayDate('before 12 October 1850', 'eu', 'hu')).toBe('12.10.1850 előtt')
    expect(formatDisplayDate('között 1850 to 1860', 'iso', 'hu')).toBe('1850 és 1860 között')
  })

  it('writes a date in the chosen format', () => {
    expect(formatDisplayDate('12 JAN 1906', 'iso', 'en')).toBe('1906-01-12')
    expect(formatDisplayDate('1906-01-12', 'eu', 'en')).toBe('12.01.1906')
    expect(formatDisplayDate('1906-01', 'us', 'en')).toBe('01/1906')
    expect(formatDisplayDate('1700-02-11 (J)', 'eu', 'en')).toBe('11.02.1700 (J)')
  })

  it('leaves alone what is no date', () => {
    for (const text of ['Szent Mihály napja', 'before the war', '1850?', ''])
      expect(formatDisplayDate(text, 'eu', 'hu')).toBe(text)
  })

  it('can be typed over: what a field shows is read back as the same date', () => {
    for (const lang of ['hu', 'en', 'de', 'fr', 'it', 'es', 'ru', 'pl', 'pt'])
      for (const format of ['iso', 'eu', 'us'] as const)
        for (const date of ['1850-03-12', 'ABT 1850', 'BEF 1850-03', 'AFT 1850-03-12', 'BET 1850-03-07 AND 1860-12-01']) {
          const shown = formatDisplayDate(date, format, lang)
          expect(normalizeDate(fromDisplayFormat(shown, format)), shown).toBe(date)
        }
  })

  it('puts the month first only for those who have chosen that', () => {
    expect(fromDisplayFormat('03/07/1885', 'us')).toBe('1885-03-07')
    expect(fromDisplayFormat('03/07/1885', 'eu')).toBe('03/07/1885')
    // There is no 27th month, so it can only be the day; the rest is not finished yet.
    for (const typed of ['27/03/1885', '3/7/188', '03.07.1885']) expect(fromDisplayFormat(typed, 'us')).toBe(typed)
  })
})

describe('ageAt', () => {
  it('is the plain year difference when months are unknown', () => {
    expect(ageAt('1956', '2024')).toBe(68)
  })

  it('subtracts a year when the birthday has not recurred yet (the burial bug)', () => {
    // Born November, buried the following January → still 67, not 68.
    expect(ageAt('1956-11-20', '2024-01-15')).toBe(67)
    // Same November birth, December death of the prior year → 67.
    expect(ageAt('1956-11-20', '2023-12-30')).toBe(67)
  })

  it('counts the year once the birthday has passed', () => {
    expect(ageAt('1956-11-20', '2024-11-21')).toBe(68)
    expect(ageAt('1956-11-20', '2024-12-01')).toBe(68)
  })

  it('handles same-month day comparison', () => {
    expect(ageAt('1956-11-20', '2024-11-19')).toBe(67)
    expect(ageAt('1956-11-20', '2024-11-20')).toBe(68)
  })

  it('returns null when a year is missing', () => {
    expect(ageAt(null, '2024')).toBeNull()
    expect(ageAt('1956', null)).toBeNull()
  })
})
