/** Value at share `q` of a sorted list, interpolated between neighbours. */
export function quantile(sorted: readonly number[], q: number): number {
  const at = (sorted.length - 1) * q
  const low = Math.floor(at)
  const next = sorted[Math.min(low + 1, sorted.length - 1)]
  return sorted[low] + (next - sorted[low]) * (at - low)
}

/** Fewer values than this say nothing about the many. */
const LEAST = 3

/** The value half of them reach; null when there are too few. */
export const median = (values: readonly number[]): number | null =>
  values.length < LEAST ? null : quantile([...values].sort((a, b) => a - b), 0.5)
