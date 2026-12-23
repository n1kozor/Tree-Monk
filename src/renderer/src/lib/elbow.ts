/** SVG paths with rounded corners between two points, in whatever direction. */

const CORNER = 14

/** Level, a step up or down in the middle, level again: for boxes side by side. */
export function elbow(x1: number, y1: number, x2: number, y2: number): string {
  if (Math.abs(y1 - y2) < 1) return `M ${x1} ${y1} H ${x2}`
  const x = (x1 + x2) / 2
  const r = Math.min(CORNER, Math.abs(y2 - y1) / 2, Math.abs(x2 - x1) / 2)
  const h = x2 > x1 ? r : -r
  const v = y2 > y1 ? r : -r
  return `M ${x1} ${y1} H ${x - h} Q ${x} ${y1} ${x} ${y1 + v} V ${y2 - v} Q ${x} ${y2} ${x + h} ${y2} H ${x2}`
}

/** The same turned by 90 degrees, for boxes above each other. It crosses over halfway,
 *  or at the height of `turn`. */
export function uprightElbow(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  { corner = CORNER, turn = (y1 + y2) / 2 }: { corner?: number; turn?: number } = {}
): string {
  if (Math.abs(x1 - x2) < 1) return `M ${x1} ${y1} V ${y2}`
  const r = Math.min(corner, Math.abs(x2 - x1) / 2, Math.abs(turn - y1), Math.abs(y2 - turn))
  const h = x2 > x1 ? r : -r
  const v = y2 > y1 ? r : -r
  return `M ${x1} ${y1} V ${turn - v} Q ${x1} ${turn} ${x1 + h} ${turn} H ${x2 - h} Q ${x2} ${turn} ${x2} ${turn + v} V ${y2}`
}
