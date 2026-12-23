import { describe, expect, it } from 'vitest'
import type { TFunction } from 'i18next'
import { convergingLines } from '../convergingLines'
import { elbow, uprightElbow } from '../elbow'
import { relationName } from '../kinship'
import { chainThrough, standings } from '../relationshipPath'

describe('standings', () => {
  it('goes up on one side of the common ancestor and down on the other', () => {
    expect(standings(['parent', 'parent', 'child', 'child'])).toEqual([
      { column: 0, row: 2 },
      { column: 0, row: 1 },
      { column: 0.5, row: 0 },
      { column: 1, row: 1 },
      { column: 1, row: 2 }
    ])
  })

  it('puts spouses side by side', () => {
    expect(standings(['spouse', 'parent'])).toEqual([
      { column: 0, row: 1 },
      { column: 1, row: 1 },
      { column: 1, row: 0 }
    ])
  })

  it('never lets two people of one generation overlap', () => {
    const kinds = ['parent', 'child', 'spouse'] as const
    for (let n = 0; n < 3 ** 6; n++) {
      const relations = Array.from({ length: 6 }, (_, i) => kinds[Math.floor(n / 3 ** i) % 3])
      const places = standings(relations)
      for (const [i, a] of places.entries())
        for (const b of places.slice(i + 1))
          if (a.row === b.row) expect(Math.abs(a.column - b.column)).toBeGreaterThanOrEqual(1)
    }
  })
})

describe('chainThrough', () => {
  it('names the common ancestor once', () => {
    const connection = { ids: ['c'], genA: 2, genB: 1, pathA: ['a', 'b', 'c'], pathB: ['x', 'c'] }
    expect(chainThrough(connection)).toEqual({ ids: ['a', 'b', 'c', 'x'], relations: ['parent', 'parent', 'child'] })
  })
})

describe('convergingLines', () => {
  const look = { width: 80, height: 40, gapX: 20, gapY: 20 }

  it('draws shared people once, between the lines that meet in them', () => {
    const { boxes, steps, width, height } = convergingLines(
      [
        ['root', 'a', 'end'],
        ['root', 'b', 'c', 'end']
      ],
      look
    )
    const at = Object.fromEntries(boxes.map(({ id, x, y }) => [id, [x, y]]))
    expect(at).toEqual({ root: [50, 180], a: [0, 120], b: [100, 120], c: [100, 60], end: [50, 0] })
    expect([width, height]).toEqual([180, 220])
    // Straight up beside "c", and only then across to "end".
    expect(steps.find((s) => s.from === 'a')?.d).toMatch(/^M 40 120 V 100 M 40 100 V 60 Q 40 50 50 50 H 80 /)
  })

  it('puts parents above all of their children', () => {
    const { boxes } = convergingLines(
      [
        ['root', 'a', 'b', 'end'],
        ['root', 'c', 'd', 'a', 'b', 'end']
      ],
      look
    )
    const y = new Map(boxes.map((b) => [b.id, b.y]))
    expect(['root', 'c', 'd', 'a', 'b', 'end'].map((id) => y.get(id))).toEqual([300, 240, 180, 120, 60, 0])
  })

  it('keeps lines to different people apart', () => {
    // The mothers of a and b stand on the far side of each other.
    const { steps } = convergingLines(
      [
        ['root', 'a', 'x', 'end'],
        ['root', 'b', 'y', 'end'],
        ['root', 'a', 'z', 'end']
      ],
      look
    )
    const heights = ['y', 'z'].map((to) => Number(/ H [\d.]+ Q [\d.]+ ([\d.]+)/.exec(steps.find((s) => s.to === to)!.d)![1]))
    expect(heights[0]).not.toBe(heights[1])
  })
})

describe('elbow', () => {
  it('is straight where nothing has to be bent', () => {
    expect(elbow(0, 5, 100, 5)).toBe('M 0 5 H 100')
    expect(uprightElbow(5, 0, 5, 100)).toBe('M 5 0 V 100')
  })
  it('rounds towards where it goes', () => {
    expect(elbow(100, 0, 0, 100)).toBe('M 100 0 H 64 Q 50 0 50 14 V 86 Q 50 100 36 100 H 0')
    expect(uprightElbow(0, 100, 50, 0, { turn: 20 })).toBe('M 0 100 V 34 Q 0 20 14 20 H 36 Q 50 20 50 6 V 0')
  })
})

describe('relationName', () => {
  const t = ((key: string, params?: Record<string, unknown>) =>
    key.endsWith('inLawWrap') ? `${params!.rel}*` : key.replace('kinship.is.', '')) as unknown as TFunction
  it('marks relatives by marriage', () => {
    expect(relationName(t, ['parent', 'child'], 'F')).toBe('sister')
    expect(relationName(t, ['parent', 'child', 'spouse'], 'F')).toBe('sister*')
    expect(relationName(t, ['spouse', 'parent'], 'M')).toBe('spouseFather')
    expect(relationName(t, ['parent', 'parent', 'parent', 'child', 'child', 'child'], 'F')).toBe('cousinDegree')
  })
})
