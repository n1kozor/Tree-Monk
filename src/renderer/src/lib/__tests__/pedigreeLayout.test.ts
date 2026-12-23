import { describe, expect, it } from 'vitest'
import { COUPLE_H, COUPLE_W, layoutPedigree, type CoupleBox } from '@/lib/pedigreeLayout'
import type { PedigreeCouple } from '@shared/types'

const couple = (id: string, more: Partial<PedigreeCouple> = {}): PedigreeCouple =>
  ({ id, fatherParents: null, motherParents: null, descendants: [], ...more }) as unknown as PedigreeCouple

const ROOT = couple('root', {
  fatherParents: couple('fathers', { fatherParents: couple('f-f'), motherParents: couple('f-m') }),
  motherParents: couple('mothers', { motherParents: couple('m-m') }),
  descendants: [couple('child-1', { descendants: [couple('grandchild-1'), couple('grandchild-2')] }), couple('child-2')]
})

const GAPS = { colGap: COUPLE_W + 60, rowGap: COUPLE_H + 20, margin: 40 }
const all = layoutPedigree(ROOT, { ...GAPS, opens: () => true })
const box = (id: string, { boxes } = all): CoupleBox => boxes.find((b) => b.couple.id === id)!

describe('the layout of the pedigree', () => {
  it('puts each generation into a column of its own', () => {
    const steps = ['grandchild-1', 'child-1', 'root', 'fathers', 'f-f'].map((id) => box(id).x)
    expect(steps).toEqual([0, 1, 2, 3, 4].map((n) => 40 + n * GAPS.colGap))
    expect(box('m-m').x).toBe(box('f-m').x)
  })

  it('puts a couple midway between those it leads to', () => {
    for (const [id, first, last] of [
      ['fathers', 'f-f', 'f-m'],
      ['mothers', 'm-m', 'm-m'],
      ['root', 'fathers', 'mothers'],
      ['child-1', 'grandchild-1', 'grandchild-2'],
      ['root', 'child-1', 'child-2']
    ])
      expect(box(id).y).toBeCloseTo((box(first).y + box(last).y) / 2)
  })

  it('keeps the cards apart and inside the drawing', () => {
    for (const a of all.boxes) {
      expect(a.x).toBeGreaterThanOrEqual(40)
      expect(a.y - COUPLE_H / 2).toBeGreaterThanOrEqual(40)
      expect(a.x + COUPLE_W).toBeLessThanOrEqual(all.width - 40)
      expect(a.y + COUPLE_H / 2).toBeLessThanOrEqual(all.height - 40)
      for (const b of all.boxes) if (a !== b && a.x === b.x) expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(COUPLE_H)
    }
  })

  it('joins every card, each parent to their own parents', () => {
    expect(all.links).toHaveLength(all.boxes.length - 1)
    const root = box('root')
    const toFathers = all.links.find((l) => l.id === 'anc-root>anc-fathers')!
    const toMothers = all.links.find((l) => l.id === 'anc-root>anc-mothers')!
    expect(toFathers.d.startsWith(`M ${root.x + COUPLE_W} ${root.y - 28} `)).toBe(true)
    expect(toMothers.d.startsWith(`M ${root.x + COUPLE_W} ${root.y + 28} `)).toBe(true)
    expect(toFathers.d.endsWith(` H ${box('fathers').x}`)).toBe(true)
  })

  it('draws only what is open', () => {
    const near = layoutPedigree(ROOT, { ...GAPS, opens: (_, side, generation) => side === 'anc' && generation < 1 })
    expect(near.boxes.map((b) => b.couple.id).sort()).toEqual(['fathers', 'mothers', 'root'])
  })

  it('tells apart the two places of a couple reached by two lines', () => {
    const both = couple('root', {
      fatherParents: couple('a', { fatherParents: couple('same') }),
      motherParents: couple('b', { fatherParents: couple('same') })
    })
    const { boxes, links } = layoutPedigree(both, { ...GAPS, opens: () => true })
    expect(new Set(boxes.map((b) => b.uid)).size).toBe(5)
    expect(new Set(links.map((l) => l.id)).size).toBe(4)
  })

  it('copes with more people than a call can take arguments', () => {
    const many = couple('root', { descendants: Array.from({ length: 150_000 }, (_, i) => couple(`c${i}`)) })
    expect(layoutPedigree(many, { ...GAPS, opens: () => true }).boxes).toHaveLength(150_001)
  })
})
