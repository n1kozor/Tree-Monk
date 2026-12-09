import { describe, expect, it } from 'vitest'
import { groupValues, nameFold, placeKey } from '../valueGrouping'
import { religionConceptOf, religionFold, withinOneEdit } from '../religionConcepts'
import type { ValueCount } from '../types'

const vc = (pairs: [string, number][]): ValueCount[] => pairs.map(([value, count]) => ({ value, count }))
const sets = (groups: { variants: ValueCount[] }[]): string[][] =>
  groups.map((g) => g.variants.map((v) => v.value).sort())

describe('religion dictionary', () => {
  it('folds case, accents, punctuation, spacing and filler words', () => {
    expect(religionFold('Róm. Kat. vallású')).toBe('romkat')
    expect(religionFold('római  katolikus')).toBe('romaikatolikus')
    expect(religionFold('röm.-kath.')).toBe('romkath')
  })

  it('keeps a "no religion" wording intact when only the negation would remain', () => {
    expect(religionFold('no religion')).toBe('noreligion')
    expect(religionConceptOf('Felekezet nélküli')?.id).toBe('none')
    expect(religionConceptOf('ohne Konfession')?.id).toBe('none')
    // "Not recorded" is not "no religion".
    expect(religionConceptOf('nincs')).toBeNull()
    expect(religionConceptOf('-')).toBeNull()
  })

  it('recognises abbreviations and other languages', () => {
    for (const v of ['r.k.', 'R. k.', 'róm. kat.', 'Római katolikus', 'Roman Catholic', 'röm.-kath.', 'katolikus', 'Rzymskokatolickie'])
      expect(religionConceptOf(v)?.id, v).toBe('romanCatholic')
    for (const v of ['gör. kat.', 'Görögkatolikus', 'Greek Catholic', 'gr.-kath.'])
      expect(religionConceptOf(v)?.id, v).toBe('greekCatholic')
    for (const v of ['gör. kel.', 'görögkeleti', 'Orthodox', 'pravoszláv']) expect(religionConceptOf(v)?.id, v).toBe('orthodox')
    for (const v of ['ref.', 'h. h.', 'Református', 'helvét hitvallású', 'reformiert', 'Calvinist'])
      expect(religionConceptOf(v)?.id, v).toBe('reformed')
    for (const v of ['ev.', 'ág. h. ev.', 'Evangélikus', 'Lutheran', 'ev.-luth.']) expect(religionConceptOf(v)?.id, v).toBe('lutheran')
    for (const v of ['izr.', 'Izraelita', 'mózes vallású', 'Jewish', 'mosaisch']) expect(religionConceptOf(v)?.id, v).toBe('jewish')
  })

  it('tolerates one typo only in long words, and never between two denominations', () => {
    expect(religionConceptOf('Római katoikus')).toEqual({ id: 'romanCatholic', typo: true })
    expect(religionConceptOf('Reformatus')?.id).toBe('reformed')
    expect(religionConceptOf('rx')).toBeNull()
    expect(religionConceptOf('Buddhista')).toBeNull()
  })

  it('withinOneEdit', () => {
    expect(withinOneEdit('foldmuves', 'foldmives')).toBe(true)
    expect(withinOneEdit('abc', 'abcd')).toBe(true)
    expect(withinOneEdit('abcd', 'abc')).toBe(true)
    expect(withinOneEdit('abc', 'axcx')).toBe(false)
    expect(withinOneEdit('abcdef', 'abcfed')).toBe(false)
  })
})

describe('groupValues — religion', () => {
  const values = vc([
    ['Római katolikus', 40],
    ['r.k.', 12],
    ['Róm. kat.', 5],
    ['Roman Catholic', 2],
    ['Református', 20],
    ['ref.', 3],
    ['h. h.', 1],
    ['Evangélikus', 4],
    ['Buddhista', 1]
  ])

  it('groups every spelling of a denomination and proposes its name in the UI language', () => {
    const groups = groupValues({ kind: 'religion', values, lang: 'hu' })
    expect(sets(groups)).toEqual([
      ['Roman Catholic', 'Róm. kat.', 'Római katolikus', 'r.k.'],
      ['Református', 'h. h.', 'ref.']
    ])
    const rc = groups[0]
    expect(rc.suggested).toBe('Római katolikus')
    expect(rc.conceptLabel).toBe('Római katolikus')
    expect(rc.reason).toBe('dictionary')
    expect(rc.confidence).toBe('similar')
    expect(rc.total).toBe(59)
    expect(rc.variants[0]).toEqual({ value: 'Római katolikus', count: 40 })
  })

  it('proposes the label of another UI language', () => {
    const groups = groupValues({ kind: 'religion', values, lang: 'de' })
    expect(groups[0].suggested).toBe('Römisch-katholisch')
  })

  it('a case-only difference is a sure match', () => {
    const groups = groupValues({ kind: 'religion', values: vc([['izraelita', 3], ['Izraelita', 5]]), lang: 'hu' })
    expect(groups).toHaveLength(1)
    expect(groups[0].confidence).toBe('same')
    expect(groups[0].reason).toBe('case')
  })

  it('unknown religions still group by spelling', () => {
    const groups = groupValues({ kind: 'religion', values: vc([['Buddhista', 3], ['buddhista', 1], ['Hindu', 1]]), lang: 'hu' })
    expect(sets(groups)).toEqual([['Buddhista', 'buddhista']])
  })
})

describe('groupValues — occupation', () => {
  it('groups case, accent and one-letter variants of long words, but not short ones', () => {
    const groups = groupValues({
      kind: 'occupation',
      values: vc([
        ['földműves', 200],
        ['Földműves', 10],
        ['földmíves', 15],
        ['napszámos', 30],
        ['Napszámos', 3],
        ['bognár', 2],
        ['bodnár', 2],
        ['tanító', 4],
        ['tanítónő', 2]
      ]),
      lang: 'hu'
    })
    expect(sets(groups)).toEqual([
      ['Napszámos', 'napszámos'],
      ['Földműves', 'földmíves', 'földműves']
    ])
    expect(groups[0].confidence).toBe('same')
    expect(groups[1].reason).toBe('typo')
    expect(groups[1].suggested).toBe('földműves')
  })
})

describe('groupValues — place', () => {
  it('recognises the country in any language', () => {
    expect(placeKey('Budapest, Magyarország')).toBe(placeKey('Budapest, Hungary'))
    expect(placeKey('Budapest, Ungarn')).toBe('budapest|@HU')
    const groups = groupValues({
      kind: 'place',
      values: vc([
        ['Budapest, Magyarország', 10],
        ['Budapest, Hungary', 3],
        ['Szeged, Magyarország', 4],
        ['Budapest', 2]
      ]),
      lang: 'hu'
    })
    expect(sets(groups)).toEqual([['Budapest, Hungary', 'Budapest, Magyarország']])
    expect(groups[0].reason).toBe('country')
  })

  it('a spacing-only difference is a sure match', () => {
    const groups = groupValues({ kind: 'place', values: vc([['Eger,Heves', 1], ['Eger, Heves', 2]]), lang: 'hu' })
    expect(groups[0].confidence).toBe('same')
  })

  it('follows the place standardization pointers', () => {
    const groups = groupValues({
      kind: 'place',
      values: vc([
        ['Csány, Heves, Hungary', 2],
        ['Csány, Heves vármegye, Magyarország', 5]
      ]),
      lang: 'hu',
      canonicalPlaces: new Map([['Csány, Heves, Hungary', 'Csány, Heves vármegye, Magyarország']])
    })
    expect(groups).toHaveLength(1)
    expect(groups[0].reason).toBe('gazetteer')
    expect(groups[0].suggested).toBe('Csány, Heves vármegye, Magyarország')
  })
})

describe('groupValues — names', () => {
  it('uses the shared name key and prefers the accented, non-shouting spelling', () => {
    expect(nameFold('Wesselényi')).toBe(nameFold('Vesselényi'))
    const groups = groupValues({
      kind: 'surname',
      values: vc([
        ['KOVÁCS', 9],
        ['Kovács', 4],
        ['Kovacs', 4],
        ['K', 3],
        ['k', 2]
      ]),
      lang: 'hu'
    })
    expect(sets(groups)).toEqual([['KOVÁCS', 'Kovacs', 'Kovács']])
    expect(groups[0].key).toBe('kovacs')
    expect(groups[0].suggested).toBe('Kovács')
    expect(groups[0].reason).toBe('accents')
  })

  it('y/i and w/v spellings are one name', () => {
    const groups = groupValues({ kind: 'surname', values: vc([['Nagy', 5], ['Nagi', 1]]), lang: 'hu' })
    expect(groups).toHaveLength(1)
    expect(groups[0].reason).toBe('spelling')
  })
})
