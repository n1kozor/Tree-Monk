import { describe, expect, it } from 'vitest'
import { labelEvery, multiples, roundStep, yearLabels } from '@/lib/chartScale'

describe('roundStep', () => {
  it('takes round steps and no more of them than asked for', () => {
    expect(roundStep(3, 4)).toBe(1)
    expect(roundStep(7, 4)).toBe(2)
    expect(roundStep(37, 4)).toBe(10)
    expect(roundStep(41, 4)).toBe(20)
    expect(roundStep(1200, 4)).toBe(500)
  })
})

describe('multiples', () => {
  it('starts and ends inside the range', () => {
    expect(multiples(12, 41, 10)).toEqual([20, 30, 40])
    expect(multiples(0, 100, 50)).toEqual([0, 50, 100])
  })
})

describe('yearLabels', () => {
  const decades = (from: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + i * 10)

  it('writes every year where there is room', () => {
    expect([...yearLabels(decades(1850, 3), 60, 40)]).toEqual([1850, 1860, 1870])
  })

  it('keeps to round years where there is not', () => {
    expect([...yearLabels(decades(1780, 13), 20, 40)]).toEqual([1780, 1800, 1820, 1840, 1860, 1880, 1900])
    expect([...yearLabels(decades(1780, 13), 12, 40)]).toEqual([1800, 1850, 1900])
  })

  it('never writes 1875 between centuries counted in forties', () => {
    const quarters = [1775, 1800, 1825, 1850, 1875, 1900]
    expect([...yearLabels(quarters, 30, 40)]).toEqual([1800, 1850, 1900])
  })
})

describe('labelEvery', () => {
  it('writes all labels where they fit, and skips as few as it must', () => {
    expect(labelEvery([30, 30, 30, 30], 40)).toBe(1)
    expect(labelEvery([30, 30, 30, 30], 30)).toBe(2)
    expect(labelEvery([30, 30, 30, 30], 12)).toBe(3)
  })

  it('lets a long label reach over its slot as long as the next one is short', () => {
    expect(labelEvery([110, 24, 24, 24], 80)).toBe(1)
  })

  it('gives up before there is a width to go by', () => {
    expect(labelEvery([30, 30, 30], 0)).toBe(3)
    expect(labelEvery([], 0)).toBe(1)
  })
})
