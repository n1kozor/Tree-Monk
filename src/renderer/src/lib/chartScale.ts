/** The smallest of 1, 2, 5, 10, 20, 50 … that covers `max` in at most `count`
 *  steps: axes count people, so there is nothing between one and two. */
export function roundStep(max: number, count: number): number {
  const least = Math.max(1, max / count)
  const power = 10 ** Math.floor(Math.log10(least))
  return ([1, 2, 5].find((n) => n * power >= least) ?? 10) * power
}

/** Every multiple of `step` from `from` to `to`, both included. */
export function multiples(from: number, to: number, step: number): number[] {
  const first = Math.ceil(from / step)
  const last = Math.floor(to / step)
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => (first + i) * step)
}

/**
 * Which of `years`, the evenly spaced beginnings of a time axis, to write under
 * it: round ones, at least `room` pixels apart. `slot` is the width of one.
 */
export function yearLabels(years: readonly number[], slot: number, room: number): Set<number> {
  if (years.length < 2) return new Set(years)
  const span = years[1] - years[0]
  const every = [1, 2, 5, 10, 20, 50].find((n) => n * slot >= room && [10, 20, 25, 50, 100, 200, 500].includes(n * span))
  return new Set(years.filter((y) => y % ((every ?? 50) * span) === 0))
}

/**
 * How many slots there are from one label to the next so that no two of them touch.
 * `widths` are those of the labels, each centred under its own slot.
 */
export function labelEvery(widths: readonly number[], slot: number, gap = 6): number {
  const fits = (every: number): boolean =>
    widths.every((width, i) => {
      const next = widths[i + every]
      return i % every > 0 || next == null || (width + next) / 2 + gap <= every * slot
    })
  let every = 1
  while (every < widths.length && !fits(every)) every++
  return every
}
