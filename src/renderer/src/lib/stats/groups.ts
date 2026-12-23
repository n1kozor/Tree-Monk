import type { Facts } from './facts'

/** Some of the tree's people under one heading. The number shown is always
 *  `ids.length`, so a figure and the list it opens cannot disagree. */
export interface Group {
  key: string
  label: string
  ids: string[]
}

/** Largest first; equal ones by name. */
const bySize = (a: Group, b: Group): number => b.ids.length - a.ids.length || a.label.localeCompare(b.label)

/**
 * Groups people by the texts `textsOf` returns for each of them. Spellings that
 * differ only in letter case are one group, labelled the way most records have
 * it. A person is counted once per group.
 */
export function groupBy(facts: readonly Facts[], textsOf: (f: Facts) => readonly string[]): Group[] {
  const groups = new Map<string, { ids: Set<string>; spellings: Map<string, number> }>()
  for (const f of facts) {
    for (const raw of textsOf(f)) {
      const text = raw.trim().replace(/\s+/g, ' ')
      if (!text) continue
      const key = text.toLowerCase()
      let g = groups.get(key)
      if (!g) groups.set(key, (g = { ids: new Set(), spellings: new Map() }))
      g.ids.add(f.id)
      g.spellings.set(text, (g.spellings.get(text) ?? 0) + 1)
    }
  }
  return [...groups]
    .map(([key, g]) => ({
      key,
      label: [...g.spellings].reduce((best, cur) => (cur[1] > best[1] ? cur : best))[0],
      ids: [...g.ids]
    }))
    .sort(bySize)
}

/** Whole years, both ends included. */
export interface Period {
  from: number
  to: number
}

const STEPS = [10, 20, 25, 50, 100]

/** Equal, round slices covering `first`–`last`, at most `max` of them — where
 *  no step is long enough for that, the longest one. */
export function periodsBetween(first: number, last: number, max: number, steps: readonly number[] = STEPS): Period[] {
  const slices = (step: number): number => Math.floor(last / step) - Math.floor(first / step) + 1
  const step = steps.find((s) => slices(s) <= max) ?? steps[steps.length - 1]
  const start = Math.floor(first / step) * step
  return Array.from({ length: slices(step) }, (_, i) => ({ from: start + i * step, to: start + (i + 1) * step - 1 }))
}

/** Which of `periods` a year falls into; -1 when outside all of them. */
export function periodIndex(periods: readonly Period[], year: number): number {
  if (!periods.length || year < periods[0].from || year > periods[periods.length - 1].to) return -1
  return Math.floor((year - periods[0].from) / (periods[0].to - periods[0].from + 1))
}
