import { describe, expect, it } from 'vitest'
import type { Family, Occupation, Person } from '@shared/types'
import { DEFAULT_QUALITY_WEIGHTS } from '@/lib/completeness'
import { buildFamilyRows, type FamilyRow } from '@/lib/familyStats'
import {
  agesAtDeath,
  ancestorCoverage,
  birthPlaces,
  buildFacts,
  eventsByMonth,
  eventsInTime,
  gaps,
  generationCount,
  givenNames,
  lifespansByBirth,
  lineParents,
  marriageAges,
  moves,
  occupations,
  periodsBetween,
  records,
  surnames,
  type FactsOptions
} from '@/lib/stats'

const NOW = 2026

function person(id: string, p: Partial<Person> = {}): Person {
  return {
    id,
    gedcomId: null,
    fsId: null,
    givenName: id,
    surname: '',
    sex: 'U',
    birthDate: null,
    birthPlace: null,
    deathDate: null,
    deathPlace: null,
    deceased: false,
    illegitimate: false,
    callName: null,
    namePrefix: null,
    nameSuffix: null,
    stillborn: false,
    isPrivate: false,
    verified: false,
    burialDate: null,
    burialPlace: null,
    christeningDate: null,
    christeningPlace: null,
    religion: null,
    birthNote: null,
    deathNote: null,
    christeningNote: null,
    burialNote: null,
    occupation: null,
    notes: null,
    profilePhotoId: null,
    profilePhotoCrop: null,
    createdAt: '',
    updatedAt: '',
    ...p
  }
}

function family(husbandId: string | null, wifeId: string | null, childIds: string[], f: Partial<Family> = {}): Family {
  return {
    id: `${husbandId}+${wifeId}`,
    gedcomId: null,
    husbandId,
    wifeId,
    marriageDate: null,
    marriagePlace: null,
    marriageOrder: null,
    relationship: null,
    notes: null,
    childIds,
    ...f
  }
}

const facts = (people: Person[], families: Family[] = [], opts: FactsOptions = {}): ReturnType<typeof buildFacts> =>
  buildFacts(people, families, { now: NOW, ...opts })

const rowsOf = (people: Person[], families: Family[]): FamilyRow[] =>
  buildFamilyRows(families, new Map(people.map((p) => [p.id, p])), new Map(), NOW)

describe('buildFacts', () => {
  it('falls back to the christening and the burial', () => {
    const [f] = facts([person('a', { christeningDate: '1850-03-02', burialDate: '1910-11-05' })])
    expect(f).toMatchObject({ birthYear: 1850, birthMonth: 3, deathYear: 1910, deathMonth: 11, age: 60, status: 'dead' })
  })

  it('takes the month from the christening only when it was in the birth year', () => {
    const [child, adult] = facts([
      person('child', { birthDate: '1850', christeningDate: '1850-03-02' }),
      person('adult', { birthDate: '1850', christeningDate: '1871-03-02' })
    ])
    expect(child.birthMonth).toBe(3)
    expect(adult.birthMonth).toBeNull()
  })

  it('drops an age the dates cannot mean', () => {
    const [negative, endless] = facts([
      person('negative', { birthDate: '1900', deathDate: '1850' }),
      person('endless', { birthDate: '1700', deathDate: '1850' })
    ])
    expect(negative.age).toBeNull()
    expect(endless.age).toBeNull()
  })

  it('does not count people from the 1700s as alive', () => {
    const people = [
      person('old', { birthDate: '1750' }),
      // Known by name only; dated by a grandchild born in 1880.
      person('grandfather'),
      person('father'),
      person('child', { birthDate: '1880', deathDate: '1950' }),
      person('young', { birthDate: '1990' }),
      person('undated')
    ]
    const families = [family('grandfather', null, ['father']), family('father', null, ['child'])]
    const status = Object.fromEntries(facts(people, families).map((f) => [f.id, f.status]))
    expect(status).toEqual({
      old: 'presumed',
      grandfather: 'presumed',
      father: 'presumed',
      child: 'dead',
      young: 'living',
      undated: 'living'
    })
  })

  it('does not date a stepfather by his stepchildren', () => {
    const people = [person('step'), person('child', { birthDate: '1880' })]
    const families = [family('step', null, ['child'], { childRelations: { child: { father: 'step', mother: null } } })]
    expect(facts(people, families)[0].status).toBe('living')
  })

  it('reads occupations from their own table, and the old column only without one', () => {
    const jobs = [{ id: '1', personId: 'a', title: ' kovács ', startDate: null, endDate: null, note: null }] as Occupation[]
    const [a, b] = facts([person('a', { occupation: 'régi' }), person('b', { occupation: 'molnár' })], [], { occupations: jobs })
    expect(a.occupations).toEqual(['kovács'])
    expect(b.occupations).toEqual(['molnár'])
  })
})

describe('grouping', () => {
  it('joins spellings that differ in letter case, under the commonest one', () => {
    const list = facts([
      person('a', { surname: 'NAGY' }),
      person('b', { surname: 'Nagy' }),
      person('c', { surname: 'Nagy ' }),
      person('d', { surname: 'Kis' })
    ])
    expect(surnames(list).map((g) => [g.label, g.ids.length])).toEqual([
      ['Nagy', 3],
      ['Kis', 1]
    ])
  })

  it('leaves out names that mean "unknown"', () => {
    expect(surnames(facts([person('a', { surname: 'N.N.' }), person('b', { surname: '?' })]))).toEqual([])
  })

  it('tells since when and where a surname occurs', () => {
    const [nagy] = surnames(
      facts([
        person('a', { surname: 'Nagy', birthDate: '1800', birthPlace: 'Gyula' }),
        person('b', { surname: 'Nagy', birthDate: '1712', birthPlace: 'Békés' }),
        person('c', { surname: 'Nagy', birthPlace: 'Békés' })
      ])
    )
    expect(nagy).toMatchObject({ from: 1712, to: 1800, place: 'Békés' })
  })

  it('counts the name people went by, else the first one', () => {
    const list = facts([
      person('a', { sex: 'M', givenName: 'Johann Peter', callName: 'Peter' }),
      person('b', { sex: 'M', givenName: 'Peter' }),
      person('c', { sex: 'M', givenName: 'István József' }),
      person('d', { sex: 'M', givenName: 'József', callName: 'Józsi' }),
      person('e', { sex: 'F', givenName: 'Mária' })
    ])
    expect(givenNames(list, 'M').map((g) => [g.label, g.ids.length])).toEqual([
      ['Peter', 2],
      ['István', 1],
      ['József', 1]
    ])
  })

  it('groups places under their canonical spelling', () => {
    const canonPlace = (raw: string): string => raw.replace('Magyarország', 'Hungary')
    const list = facts(
      [person('a', { birthPlace: 'Csány, Hungary' }), person('b', { birthPlace: 'Csány, Magyarország' })],
      [],
      { canonPlace }
    )
    expect(birthPlaces(list)).toEqual([{ key: 'csány, hungary', label: 'Csány, Hungary', ids: ['a', 'b'] }])
  })

  it('lists who died away from their birthplace', () => {
    const list = facts([
      person('a', { birthPlace: 'Békés', deathPlace: 'Pécs' }),
      person('b', { birthPlace: 'Békés', deathPlace: 'Pécs' }),
      person('c', { birthPlace: 'Békés', deathPlace: 'Békés' }),
      person('d', { birthPlace: 'Békés' })
    ])
    expect(moves(list)).toMatchObject([{ from: 'Békés', to: 'Pécs', ids: ['a', 'b'] }])
  })

  it('counts an occupation once per person', () => {
    const jobs = ['kovács', 'Kovács'].map((title, i) => ({ id: `${i}`, personId: 'a', title, startDate: null, endDate: null, note: null }))
    expect(occupations(facts([person('a')], [], { occupations: jobs }))[0].ids).toEqual(['a'])
  })
})

describe('time axes', () => {
  it('uses round, equal periods and no more than asked for', () => {
    expect(periodsBetween(1853, 1871, 10)).toEqual([
      { from: 1850, to: 1859 },
      { from: 1860, to: 1869 },
      { from: 1870, to: 1879 }
    ])
    const long = periodsBetween(1512, 2020, 24)
    expect(long.length).toBeLessThanOrEqual(24)
    expect(long[0].from).toBe(1500)
  })

  it('counts births, deaths and weddings on one axis', () => {
    const people = [person('h', { birthDate: '1850', deathDate: '1912' }), person('w', { birthDate: '1855' })]
    const families = [family('h', 'w', [], { marriageDate: '1876-02-10' })]
    const time = eventsInTime(facts(people, families), rowsOf(people, families))
    const at = (year: number): number => time.periods.findIndex((p) => p.from <= year && year <= p.to)
    expect(time.births[at(1850)]).toEqual(['h', 'w'])
    expect(time.marriages[at(1876)]).toEqual(['h+w'])
    expect(time.deaths[at(1912)]).toEqual(['h'])
  })

  it('puts events under their month', () => {
    const people = [person('h', { birthDate: '1850-01-05', deathDate: '12 DEC 1912' }), person('w', { birthDate: '1855' })]
    const families = [family('h', 'w', [], { marriageDate: '1876-02-10' })]
    const months = eventsByMonth(facts(people, families), rowsOf(people, families))
    expect(months.births[0]).toEqual(['h'])
    expect(months.marriages[1]).toEqual(['h+w'])
    expect(months.deaths[11]).toEqual(['h'])
    expect(months.births.flat()).toHaveLength(1)
  })
})

describe('marriageAges', () => {
  const wedding = (id: string, year: number, husband: number, wife: number): FamilyRow[] =>
    rowsOf(
      [
        person(`${id}h`, { sex: 'M', birthDate: String(year - husband) }),
        person(`${id}w`, { sex: 'F', birthDate: String(year - wife) })
      ],
      [family(`${id}h`, `${id}w`, [], { marriageDate: String(year) })]
    )

  it('takes the median and keeps the empty stretch between', () => {
    const cohorts = marriageAges([
      ...wedding('a', 1801, 24, 18),
      ...wedding('b', 1802, 26, 20),
      ...wedding('c', 1803, 60, 22),
      ...wedding('d', 1860, 30, 25)
    ])
    expect(cohorts.map((c) => [c.period.from, c.ids.length, c.husband, c.wife])).toEqual([
      [1800, 3, 26, 20],
      [1825, 0, null, null],
      [1850, 1, null, null]
    ])
  })
})

describe('ages at death', () => {
  const born = (id: string, birth: number, age: number): Person =>
    person(id, { birthDate: String(birth), deathDate: String(birth + age) })

  it('keeps empty bands, so the axis stays even', () => {
    const bands = agesAtDeath(facts([born('a', 1850, 3), born('b', 1850, 42)]))
    expect(bands).toHaveLength(10)
    expect(bands.map((b) => b.ids.length)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 0, 0])
  })

  it('goes on past ninety-nine only for those who did', () => {
    const bands = agesAtDeath(facts([born('a', 1850, 101)]))
    expect(bands[bands.length - 1]).toEqual({ from: 100, to: 109, ids: ['a'] })
    const older = agesAtDeath(facts([born('a', 1850, 101), born('b', 1850, 117)]))
    expect(older).toHaveLength(11)
    expect(older[10]).toEqual({ from: 100, to: 117, ids: ['a', 'b'] })
  })

  it('leaves out generations that are still alive', () => {
    const people = [
      ...[1, 40, 60, 70, 80].map((age, i) => born(`old${i}`, 1860, age)),
      ...[20, 25, 30, 35, 40].map((age, i) => born(`new${i}`, 1960, age))
    ]
    const { rows, openFrom } = lifespansByBirth(facts(people), NOW)
    expect(rows.flatMap((r) => r.ids).every((id) => id.startsWith('old'))).toBe(true)
    expect(rows[0]).toMatchObject({ median: 60, quartiles: [40, 70], diedYoung: ['old0'] })
    expect(openFrom).not.toBeNull()
    expect(openFrom! + 100).toBeGreaterThan(NOW - 25)
  })

  it('gives no median for a handful of people', () => {
    const { rows } = lifespansByBirth(facts([born('a', 1860, 30), born('b', 1861, 50)]), NOW)
    expect(rows[0]).toMatchObject({ median: null, quartiles: null })
  })
})

describe('ancestorCoverage', () => {
  const ids = (...list: string[]): Set<string> => new Set(list)

  it('counts filled places per generation and says where the pedigree stops', () => {
    const families = [family('f', 'm', ['root']), family('ff', null, ['f'])]
    const { generations, openEnds } = ancestorCoverage('root', lineParents(families, ids('root', 'f', 'm', 'ff')))
    expect(generations.map((g) => [g.depth, g.known, g.possible])).toEqual([
      [1, 2, 2],
      [2, 1, 4]
    ])
    expect(openEnds).toEqual([
      { id: 'f', sosa: 2, depth: 2, missing: 'mother' },
      { id: 'm', sosa: 3, depth: 2, missing: 'both' },
      { id: 'ff', sosa: 4, depth: 3, missing: 'both' }
    ])
  })

  it('counts an ancestor of two lines twice, but lists them once', () => {
    // The parents are first cousins: they share one pair of grandparents.
    const families = [
      family('f', 'm', ['root']),
      family('ff', 'fm', ['f']),
      family('mf', 'mm', ['m']),
      family('x', 'y', ['ff', 'mf'])
    ]
    const { generations } = ancestorCoverage(
      'root',
      lineParents(families, ids('root', 'f', 'm', 'ff', 'fm', 'mf', 'mm', 'x', 'y'))
    )
    expect(generations[2]).toMatchObject({ depth: 3, known: 4, possible: 8 })
    expect(generations[2].ids).toEqual(['x', 'y'])
  })

  it('follows adoption where no birth parent is known, never a stepfather', () => {
    const adopted = [family('a', null, ['root'], { childRelations: { root: { father: 'adopted', mother: null } } })]
    const step = [family('s', null, ['root'], { childRelations: { root: { father: 'step', mother: null } } })]
    expect(ancestorCoverage('root', lineParents(adopted, ids('root', 'a'))).generations).toHaveLength(1)
    expect(ancestorCoverage('root', lineParents(step, ids('root', 's'))).generations).toHaveLength(0)
  })

  it('survives a person recorded as their own ancestor', () => {
    const families = [family('f', null, ['root']), family('root', null, ['f'])]
    const parents = lineParents(families, ids('root', 'f'))
    expect(ancestorCoverage('root', parents).generations.length).toBeLessThanOrEqual(1)
    expect(generationCount(['root', 'f'], parents)).toBe(2)
  })

  it('measures the longest line in generations', () => {
    const families = [family('b', null, ['a']), family('c', null, ['b'])]
    const all = ids('a', 'b', 'c', 'z')
    expect(generationCount(all, lineParents(families, all))).toBe(3)
  })
})

describe('gaps', () => {
  const people = [
    person('h', { birthDate: '1850', deathDate: '1910' }),
    person('w', { deceased: true }),
    person('kid', { birthDate: '1990', birthPlace: 'Gyula' })
  ]
  const families = [family('h', 'w', ['kid']), family('h', null, []), family('kid', 'w', [], { relationship: 'partner' })]
  const find = (list: ReturnType<typeof gaps>, field: string) => list.find((g) => g.field === field)

  it('asks for a death only from the dead and for a wedding only from the married', () => {
    const list = gaps(facts(people, families), rowsOf(people, families))
    expect(find(list, 'birthPlace')).toMatchObject({ due: ['h', 'w', 'kid'], missing: ['h', 'w'] })
    expect(find(list, 'deathDate')).toMatchObject({ due: ['h', 'w'], missing: ['w'] })
    expect(find(list, 'marriageDate')).toMatchObject({ of: 'families', due: ['h+w'], missing: ['h+w'] })
  })

  it('leaves out what the user gave no weight, and sources until they are known', () => {
    const weights = { ...DEFAULT_QUALITY_WEIGHTS, photo: 0 }
    const list = gaps(facts(people, families), rowsOf(people, families), { weights })
    expect(find(list, 'photo')).toBeUndefined()
    expect(find(list, 'source')).toBeUndefined()
    const sourced = gaps(facts(people, families), [], { sourced: new Set(['h']) })
    expect(find(sourced, 'source')).toMatchObject({ missing: ['w', 'kid'] })
  })
})

describe('records', () => {
  it('names every holder of a tie, once', () => {
    const people = [
      person('m', { birthDate: '1850', deathDate: '1930' }),
      person('n', { birthDate: '1860', deathDate: '1940' }),
      person('t1', { birthDate: '1870-05-01' }),
      person('t2', { birthDate: '1870-05-01' })
    ]
    const families = [family(null, 'm', ['t1', 't2'])]
    const all = records(facts(people, families), rowsOf(people, families))
    const get = (key: string) => all.find((r) => r.key === key)
    expect(get('earliestBirth')).toMatchObject({ value: 1850, holders: [['m']] })
    expect(get('latestBirth')).toMatchObject({ value: 1870, holders: [['t1'], ['t2']] })
    expect(get('longestLife')).toMatchObject({ value: 80, holders: [['m'], ['n']] })
    expect(get('mostChildren')).toMatchObject({ value: 2, holders: [['m']] })
    expect(get('youngestParent')).toMatchObject({ value: 20, holders: [['m']] })
  })

  it('does not credit a stepfather with his stepchildren', () => {
    const people = [person('s', { birthDate: '1850' }), person('c', { birthDate: '1870' })]
    const families = [family('s', null, ['c'], { childRelations: { c: { father: 'step', mother: null } } })]
    const all = records(facts(people, families), rowsOf(people, families))
    expect(all.find((r) => r.key === 'mostChildren')).toBeUndefined()
    expect(all.find((r) => r.key === 'youngestParent')).toBeUndefined()
  })

  it('ignores ages that can only be typing errors', () => {
    const people = [person('p', { birthDate: '1868' }), person('c', { birthDate: '1870' })]
    const families = [family('p', null, ['c'])]
    expect(records(facts(people, families), rowsOf(people, families)).map((r) => r.key)).toEqual([
      'earliestBirth',
      'latestBirth',
      'mostChildren'
    ])
  })
})
