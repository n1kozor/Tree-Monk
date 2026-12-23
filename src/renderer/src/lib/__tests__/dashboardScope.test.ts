import { describe, expect, it } from 'vitest'
import type { ChildRelation, Family, Person } from '@shared/types'
import { scopePeople, type DashboardScope } from '../dashboardScope'

/**
 * The family used below (>> = the starting person):
 *
 *   nagyapa ─⚭─ nagyanya          nagyapa ─⚭2─ második (later wife)
 *        ├── apa ─⚭─ anya                 └── féltestvér-nagybácsi
 *        │     ├── >> én ─⚭─ párom ── gyermek
 *        │     └── testvér ─⚭─ sógornő ── unokaöcs
 *        └── nagynéni ─⚭─ nagynéni férje
 *   párom's parents: após ─⚭─ anyós
 *   sógornő's other marriage: előző férj ─⚭─ sógornő ── idegen gyermek
 */
const NAMES = [
  'nagyapa', 'nagyanya', 'masodik', 'felnagybacsi', 'apa', 'anya', 'en', 'parom', 'gyermek', 'testver',
  'sogorno', 'unokaocs', 'nagyneni', 'nagynenifej', 'apos', 'anyos', 'elozoferj', 'idegengyermek'
] as const

const person = (id: string): Person => ({ id, givenName: id, surname: '' }) as Person
const family = (
  id: string,
  husbandId: string | null,
  wifeId: string | null,
  childIds: string[] = [],
  childRelations?: Record<string, { father: ChildRelation | null; mother: ChildRelation | null }>
): Family => ({ id, husbandId, wifeId, childIds, childRelations }) as Family

const PEOPLE = NAMES.map(person)
const FAMILIES = [
  family('f1', 'nagyapa', 'nagyanya', ['apa', 'nagyneni']),
  family('f2', 'nagyapa', 'masodik', ['felnagybacsi']),
  family('f3', 'apa', 'anya', ['en', 'testver']),
  family('f4', 'en', 'parom', ['gyermek']),
  family('f5', 'testver', 'sogorno', ['unokaocs']),
  family('f6', 'nagynenifej', 'nagyneni'),
  family('f7', 'apos', 'anyos', ['parom']),
  family('f8', 'elozoferj', 'sogorno', ['idegengyermek'])
]

const run = (scope: DashboardScope, includeSpouses = false, people = PEOPLE, families = FAMILIES) =>
  scopePeople(people, families, { scope, rootId: 'en', includeSpouses })
const ids = (r: ReturnType<typeof run>): string[] => [...r.ids].sort()

const BLOOD = ['anya', 'apa', 'en', 'felnagybacsi', 'gyermek', 'nagyanya', 'nagyapa', 'nagyneni', 'testver', 'unokaocs']

describe('scopePeople — bloodline', () => {
  it('leaves out every spouse who only married in: an ancestor’s later wife and the collateral spouses', () => {
    expect(ids(run('blood'))).toEqual(BLOOD)
  })

  it('counts them only when asked, and says how many they are', () => {
    const r = run('blood', true)
    expect(ids(r)).toEqual([...BLOOD, 'masodik', 'nagynenifej', 'parom', 'sogorno'].sort())
    expect(r.spousesAdded).toBe(4)
    // Never the in-laws' own relatives, nor a spouse's other marriage.
    for (const id of ['apos', 'anyos', 'elozoferj', 'idegengyermek']) expect(r.ids.has(id)).toBe(false)
  })

  it('keeps the marriages of blood relatives, not the other marriages of their spouses', () => {
    expect(run('blood').families.map((f) => f.id)).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6'])
  })
})

describe('scopePeople — parents who are not birth parents', () => {
  const people = [...PEOPLE, ...['mostohaapa', 'mostoha-nagyapa', 'mostohatestver', 'orokbefogadott'].map(person)]
  const withStep = (relation: ChildRelation): Family[] => [
    ...FAMILIES,
    family('f9', 'mostohaapa', 'anya', ['en', 'mostohatestver'], {
      en: { father: relation, mother: null },
      mostohatestver: { father: null, mother: 'step' }
    }),
    family('f10', 'mostoha-nagyapa', null, ['mostohaapa'])
  ]

  it('never lets a stepfather’s family into the bloodline or among the ancestors', () => {
    for (const scope of ['blood', 'ancestors'] as const) {
      const r = run(scope, false, people, withStep('step'))
      for (const id of ['mostohaapa', 'mostoha-nagyapa', 'mostohatestver']) expect(r.ids.has(id)).toBe(false)
    }
    expect(ids(run('blood', false, people, withStep('step')))).toEqual(BLOOD)
  })

  it('treats adoption as a line of descent, but not as blood', () => {
    const adopted = withStep('adopted')
    expect(run('ancestors', false, people, adopted).ids.has('mostoha-nagyapa')).toBe(true)
    expect(run('blood', false, people, adopted).ids.has('mostoha-nagyapa')).toBe(false)

    const child = [
      ...FAMILIES.filter((f) => f.id !== 'f4'),
      family('f4', 'en', 'parom', ['gyermek', 'orokbefogadott'], { orokbefogadott: { father: 'adopted', mother: 'adopted' } })
    ]
    expect(run('descendants', false, people, child).ids.has('orokbefogadott')).toBe(true)
    expect(run('blood', false, people, child).ids.has('orokbefogadott')).toBe(false)
  })
})

describe('scopePeople — the other circles', () => {
  it('walks only up, or only down', () => {
    expect(ids(run('ancestors'))).toEqual(['anya', 'apa', 'en', 'nagyanya', 'nagyapa'])
    expect(ids(run('descendants'))).toEqual(['en', 'gyermek'])
    expect(run('blood').depth).toEqual({ up: 2, down: 1 })
  })

  it('returns the whole tree when there is nothing to measure from', () => {
    const r = scopePeople(PEOPLE, FAMILIES, { scope: 'blood', includeSpouses: false })
    expect(r.isAll).toBe(true)
    expect(r.people).toHaveLength(PEOPLE.length)
  })

  it('survives data in which someone is their own ancestor', () => {
    const loop = [...FAMILIES, family('f11', 'gyermek', null, ['nagyapa'])]
    expect(run('blood', false, PEOPLE, loop).ids.has('en')).toBe(true)
  })
})
