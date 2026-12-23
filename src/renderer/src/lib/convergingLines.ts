import { uprightElbow } from './elbow'

/** Several lines from one person up to another, ready to be drawn. */
export interface ConvergingLines {
  /** Top left corners of the boxes. */
  boxes: { id: string; x: number; y: number }[]
  /** From each child to its parent, as SVG paths; what several lines share, once. */
  steps: { from: string; to: string; d: string }[]
  width: number
  height: number
}

/** Something that takes up room in a row: a person, or a line on its way past. */
interface Point {
  /** From the lowest one upwards. */
  row: number
  lanes: number[]
  x: number
}

const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / values.length

/** How far up everybody stands: above all of his or her children. */
function rowsOf(steps: readonly { from: string; to: string }[], start: string): Map<string, number> {
  const rows = new Map([[start, 0]])
  let changed = true
  // Ends even if somebody were his own ancestor.
  for (let round = 0; changed && round <= steps.length; round++) {
    changed = false
    for (const { from, to } of steps) {
      const row = (rows.get(from) ?? 0) + 1
      if (row > (rows.get(to) ?? 0)) {
        rows.set(to, row)
        changed = true
      }
    }
  }
  return rows
}

/**
 * All `lines` begin and end at the same person; the order of the lines is their order
 * from left to right. Who is on several of them is drawn once, halfway between the
 * lines that meet there; so the branches part and close again. No line runs through a
 * box or lies on another one that leads to somebody else.
 */
export function convergingLines(
  lines: readonly (readonly string[])[],
  { width, height, gapX, gapY }: { width: number; height: number; gapX: number; gapY: number }
): ConvergingLines {
  const lanes = new Map<string, number[]>()
  const steps = new Map<string, { from: string; to: string; lanes: number[] }>()
  lines.forEach((line, lane) =>
    line.forEach((id, i) => {
      lanes.set(id, [...(lanes.get(id) ?? []), lane])
      const to = line[i + 1]
      if (!to) return
      const step = steps.get(`${id}>${to}`)
      if (step) step.lanes.push(lane)
      else steps.set(`${id}>${to}`, { from: id, to, lanes: [lane] })
    })
  )
  const rows = rowsOf([...steps.values()], lines[0][0])
  const people = new Map<string, Point>([...lanes].map(([id, on]) => [id, { row: rows.get(id)!, lanes: on, x: 0 }]))
  // A line that skips rows keeps a place free in each of them.
  const routes = [...steps.values()].map(({ from, to, lanes: on }) => {
    const [child, parent] = [people.get(from)!, people.get(to)!]
    const between = Array.from({ length: Math.max(0, parent.row - child.row - 1) }, (_, i): Point => {
      return { row: child.row + 1 + i, lanes: on, x: 0 }
    })
    return { from, to, points: [child, ...between, parent] }
  })
  const points = [...people.values(), ...routes.flatMap((route) => route.points.slice(1, -1))]

  const apart = width + gapX
  const last = Math.max(...points.map((p) => p.row))
  for (let row = 0; row <= last; row++) {
    const wanted = new Map(points.filter((p) => p.row === row).map((p) => [p, mean(p.lanes) * apart]))
    const inOrder = [...wanted.keys()].sort((a, b) => wanted.get(a)! - wanted.get(b)!)
    // Pushed apart where two are too close, then the row is centred again.
    let right = -Infinity
    for (const p of inOrder) right = p.x = Math.max(wanted.get(p)!, right + apart)
    const shift = mean([...wanted.values()]) - mean(inOrder.map((p) => p.x))
    for (const p of inOrder) p.x += shift
  }
  const left = Math.min(...points.map((p) => p.x))
  for (const p of points) p.x -= left

  // Between two rows the lines to one parent cross over at the same height; where they
  // would lie on those to another parent, at another one.
  const turns = new Map<Point, number>()
  for (let row = 1; row <= last; row++) {
    const spans = new Map<Point, [number, number]>()
    for (const { points: route } of routes)
      route.forEach((p, i) => {
        if (p.row !== row || !i) return
        const [from, to] = spans.get(p) ?? [p.x, p.x]
        spans.set(p, [Math.min(from, route[i - 1].x), Math.max(to, route[i - 1].x)])
      })
    const ends: number[] = []
    const heights = new Map<Point, number>()
    for (const [p, [from, to]] of [...spans].sort(([, a], [, b]) => a[0] - b[0] || a[1] - b[1])) {
      const free = ends.findIndex((end) => end <= from)
      const at = free < 0 ? ends.length : free
      ends[at] = to
      heights.set(p, at)
    }
    for (const [p, at] of heights) turns.set(p, ((at + 1) / (ends.length + 1)) * gapY)
  }

  const top = (row: number): number => (last - row) * (height + gapY)
  const middle = width / 2
  return {
    boxes: [...people].map(([id, { x, row }]) => ({ id, x, y: top(row) })),
    steps: routes.map(({ from, to, points: route }) => ({
      from,
      to,
      d: route
        .slice(1)
        .map((p, i) => {
          const below = route[i]
          const start = top(below.row) + (i ? height : 0)
          const end = top(p.row) + height
          return uprightElbow(below.x + middle, start, p.x + middle, end, { turn: end + turns.get(p)! })
        })
        .join(' ')
    })),
    width: Math.max(...points.map((p) => p.x)) + width,
    height: top(0) + height
  }
}
