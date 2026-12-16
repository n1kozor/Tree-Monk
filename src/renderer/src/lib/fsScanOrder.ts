import type { FsScanResult } from '@/store/useAppStore'

/** How the FamilySearch change list is ordered. */
export type FsScanSort = 'most' | 'least' | 'name' | 'scan'
export const FS_SCAN_SORTS: readonly FsScanSort[] = ['most', 'least', 'name', 'scan']

/** Number of pending changes one row stands for — the count the list sorts by. */
export function fsScanChangeCount(r: Pick<FsScanResult, 'fields' | 'relatives' | 'content' | 'removed'>): number {
  return r.fields + r.relatives + r.content + r.removed
}

/**
 * The worklist order. What is still to do comes first: persons deleted or
 * merged on FamilySearch on top (they need a decision, not a refresh), then
 * the chosen order; the finished rows follow in the same order. Rows without
 * a change are not part of the list. Ties fall back to the name, and in the
 * order the scan found them to the scan order.
 */
export function orderFsScanResults<R extends FsScanResult>(
  results: readonly R[],
  sort: FsScanSort,
  nameOf: (r: R) => string,
  locale?: string
): R[] {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true })
  const found = new Map(results.map((r, i) => [r, i]))
  const byName = (a: R, b: R): number => collator.compare(nameOf(a), nameOf(b))
  const byScan = (a: R, b: R): number => found.get(a)! - found.get(b)!
  const chosen = (a: R, b: R): number => {
    if (sort === 'most') return fsScanChangeCount(b) - fsScanChangeCount(a) || byName(a, b)
    if (sort === 'least') return fsScanChangeCount(a) - fsScanChangeCount(b) || byName(a, b)
    if (sort === 'name') return byName(a, b)
    return 0
  }
  return results
    .filter((r) => r.status !== 'ok')
    .sort(
      (a, b) =>
        Number(!!a.done) - Number(!!b.done) ||
        Number(b.status === 'deleted') - Number(a.status === 'deleted') ||
        chosen(a, b) ||
        byScan(a, b)
    )
}

const SORT_KEY = 'tm_fs_scan_sort'
const HIDE_KEY = 'tm_fs_scan_hide_done'

/** The list's sort and "hide finished" choice, remembered between scans. */
export interface FsScanView {
  sort: FsScanSort
  hideDone: boolean
}

export function loadFsScanView(): FsScanView {
  try {
    const sort = localStorage.getItem(SORT_KEY)
    return {
      sort: FS_SCAN_SORTS.includes(sort as FsScanSort) ? (sort as FsScanSort) : 'most',
      hideDone: localStorage.getItem(HIDE_KEY) !== '0'
    }
  } catch {
    return { sort: 'most', hideDone: true }
  }
}

export function saveFsScanView(view: FsScanView): void {
  try {
    localStorage.setItem(SORT_KEY, view.sort)
    localStorage.setItem(HIDE_KEY, view.hideDone ? '1' : '0')
  } catch {
    /* storage unavailable — the choice lasts for this session only */
  }
}
