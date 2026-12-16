import { beforeEach, describe, expect, it } from 'vitest'
import {
  fsScanChangeCount,
  loadFsScanView,
  orderFsScanResults,
  saveFsScanView,
  type FsScanSort
} from '../fsScanOrder'
import type { FsScanResult } from '@/store/useAppStore'

const row = (name: string, counts: Partial<FsScanResult> = {}): FsScanResult => ({
  personId: name,
  name,
  status: 'changed',
  fields: 0,
  relatives: 0,
  content: 0,
  removed: 0,
  ...counts
})

// Found by the scan in this order.
const results: FsScanResult[] = [
  row('Kovács Márta', { fields: 1 }),
  row('Ábel Pál', { fields: 2, content: 3, removed: 1 }),
  row('Ok Olga', { status: 'ok' }),
  row('Szűcs Mária', { status: 'deleted' }),
  row('Benkő Ödön', { relatives: 1, removed: 2 }),
  row('Zala Zoltán', { fields: 1, done: 'synced' }),
  row('Bárány Béla', { content: 3 })
]
const names = (sort: FsScanSort, locale = 'hu'): string[] =>
  orderFsScanResults(results, sort, (r) => r.name, locale).map((r) => r.name)

describe('FamilySearch change list order', () => {
  it('counts every kind of pending change', () => {
    expect(fsScanChangeCount(results[1])).toBe(6)
    expect(fsScanChangeCount(results[4])).toBe(3)
  })

  it('puts the most changes first, deleted persons on top and finished rows last', () => {
    expect(names('most')).toEqual(['Szűcs Mária', 'Ábel Pál', 'Bárány Béla', 'Benkő Ödön', 'Kovács Márta', 'Zala Zoltán'])
  })

  it('can start with the fewest changes, ties in name order', () => {
    expect(names('least')).toEqual(['Szűcs Mária', 'Kovács Márta', 'Bárány Béla', 'Benkő Ödön', 'Ábel Pál', 'Zala Zoltán'])
  })

  it('sorts by name with the language collation', () => {
    expect(names('name')).toEqual(['Szűcs Mária', 'Ábel Pál', 'Bárány Béla', 'Benkő Ödön', 'Kovács Márta', 'Zala Zoltán'])
    const hu = orderFsScanResults([row('Ödön'), row('Olga'), row('Pál')], 'name', (r) => r.name, 'hu').map((r) => r.name)
    expect(hu).toEqual(['Olga', 'Ödön', 'Pál'])
  })

  it('keeps the order the scan found them in', () => {
    expect(names('scan')).toEqual(['Szűcs Mária', 'Kovács Márta', 'Ábel Pál', 'Benkő Ödön', 'Bárány Béla', 'Zala Zoltán'])
  })

  it('moves a row ticked off by hand to the end and leaves the input alone', () => {
    const ticked = results.map((r) => (r.name === 'Szűcs Mária' ? { ...r, done: 'manual' as const } : r))
    const order = orderFsScanResults(ticked, 'most', (r) => r.name, 'hu').map((r) => r.name)
    expect(order.slice(-2)).toEqual(['Szűcs Mária', 'Zala Zoltán'])
    expect(results[0].name).toBe('Kovács Márta')
  })
})

describe('FamilySearch change list view settings', () => {
  beforeEach(() => localStorage.clear())

  it('defaults to most changes first with finished rows hidden', () => {
    expect(loadFsScanView()).toEqual({ sort: 'most', hideDone: true })
  })

  it('remembers the choice and ignores an unknown value', () => {
    saveFsScanView({ sort: 'name', hideDone: false })
    expect(loadFsScanView()).toEqual({ sort: 'name', hideDone: false })
    localStorage.setItem('tm_fs_scan_sort', 'bogus')
    expect(loadFsScanView().sort).toBe('most')
  })
})
