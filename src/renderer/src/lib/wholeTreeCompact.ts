import type { WholeEdge, WholeNode } from './wholeTree'
import { Lanes, LINE_COLOURS, ROOM } from './wholeTreeLanes'

const CARD_WIDTH = 240
const CARD_HEIGHT = 128

/** A spatial family network for datasets that are too wide for generation rows.
 * Every card owns a grid cell. Related cards are placed near one another, then
 * local swaps shorten the links. Links use the gutters, never card interiors,
 * and every family has a lane of its own in each gutter. */
export function compactWholeGroup(nodes: WholeNode[], edges: WholeEdge[], columns = 24): { width: number; height: number } {
  const maxColumns = Math.max(4, Math.min(80, Math.round(columns) || 24))
  const byId = new Map(nodes.map(n => [n.id, n]))
  const neighbours = new Map(nodes.map(n => [n.id, [] as string[]]))
  for (const e of edges) { neighbours.get(e.source)!.push(e.target); neighbours.get(e.target)!.push(e.source) }
  for (const adjacent of neighbours.values()) adjacent.sort()
  const slots = new Map<string, { x: number; y: number }>()
  const occupied = new Map<string, string>()
  const key = (x: number, y: number): string => `${x},${y}`
  const put = (id: string, x: number, y: number): void => { slots.set(id, { x, y }); occupied.set(key(x, y), id) }
  const seed = [...nodes].sort((a, b) => neighbours.get(b.id)!.length - neighbours.get(a.id)!.length || a.id.localeCompare(b.id))[0]
  if (!seed) return { width: 0, height: 0 }
  const queue = [seed.id], queued = new Set(queue)
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i], adjacent = neighbours.get(id)!
    const placed = adjacent.flatMap(n => slots.has(n) ? [slots.get(n)!] : [])
    const cx = placed.length ? Math.round(placed.reduce((sum, p) => sum + p.x, 0) / placed.length) : Math.floor(maxColumns / 2)
    const cy = placed.length ? Math.round(placed.reduce((sum, p) => sum + p.y, 0) / placed.length) : 0
    let best: { x: number; y: number; score: number } | null = null
    for (let radius = 0; !best; radius++) {
      for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius || cx + dx < 0 || cx + dx >= maxColumns || occupied.has(key(cx + dx, cy + dy))) continue
        const x = cx + dx, y = cy + dy
        const score = placed.reduce((sum, p) => sum + Math.abs(x - p.x) + Math.abs(y - p.y), 0) + ((x - maxColumns / 2) ** 2 + y * y) * 0.015
        if (!best || score < best.score) best = { x, y, score }
      }
    }
    put(id, best.x, best.y)
    for (const next of adjacent) if (!queued.has(next)) { queued.add(next); queue.push(next) }
  }
  const cost = (id: string, x: number, y: number, swapped?: string, old?: { x: number; y: number }): number => neighbours.get(id)!.reduce((sum, next) => {
    const p = next === swapped ? old! : slots.get(next)!
    return sum + Math.abs(p.x - x) + Math.abs(p.y - y)
  }, 0)
  // Bounded local optimisation; no recursive walk and no quadratic force solver.
  for (let pass = 0; pass < 12; pass++) {
    let changed = false
    for (const id of queue) {
      const current = slots.get(id)!
      let chosen: { x: number; y: number; other?: string; gain: number } | null = null
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue
        const x = current.x + dx, y = current.y + dy, other = occupied.get(key(x, y))
        if (x < 0 || x >= maxColumns) continue
        const before = cost(id, current.x, current.y) + (other ? cost(other, x, y) : 0)
        const after = cost(id, x, y, other, current) + (other ? cost(other, current.x, current.y, id, { x, y }) : 0)
        const gain = before - after
        if (gain > 0 && (!chosen || gain > chosen.gain)) chosen = { x, y, other, gain }
      }
      if (chosen) {
        occupied.delete(key(current.x, current.y))
        if (chosen.other) put(chosen.other, current.x, current.y)
        put(id, chosen.x, chosen.y); changed = true
      }
    }
    if (!changed) break
  }
  const xs = [...slots.values()].map(p => p.x), ys = [...slots.values()].map(p => p.y)
  const minX = Math.min(...xs), minY = Math.min(...ys)
  const cols = Math.max(...xs) - minX + 1, rows = Math.max(...ys) - minY + 1
  const colOf = (id: string): number => slots.get(id)!.x - minX
  const rowOf = (id: string): number => slots.get(id)!.y - minY

  // Between two columns, on the side one comes from. Within a row no such way is needed.
  const upright = Array.from({ length: cols + 1 }, () => new Lanes())
  const gutterOf = ({ source, target }: WholeEdge): number | null =>
    rowOf(source) === rowOf(target) ? null : colOf(source) > colOf(target) ? colOf(target) + 1 : colOf(target)
  for (const edge of edges) {
    const gutter = gutterOf(edge)
    // Each row counts as a place: whoever ends in the one where another begins, needs a lane beside it.
    if (gutter !== null) for (const id of [edge.source, edge.target]) upright[gutter].enter(edge.familyId, rowOf(id) * 100)
  }
  const columnAt: number[] = [], gutterAt: number[] = []
  let width = 14
  for (const [i, lanes] of upright.entries()) {
    lanes.sort()
    gutterAt[i] = width + ROOM
    width += lanes.depth(i && i < cols ? 36 : 18)
    columnAt[i] = width
    if (i < cols) width += CARD_WIDTH
  }

  // At a person each line has a place of its own; those of a family begin together.
  const ports = new Map(nodes.map(n => [n.id, [] as string[]]))
  for (const edge of edges) ports.get(edge.childId ? edge.target : edge.source)!.push(edge.id)
  const portX = (id: string, edge: WholeEdge): number => {
    const list = ports.get(id)!, middle = columnAt[colOf(id)] + CARD_WIDTH / 2
    if (!list.length) return middle
    return Math.round(middle + (list.indexOf(edge.id) - (list.length - 1) / 2) * Math.min(20, (CARD_WIDTH - 30) / list.length))
  }
  const laneX = (edge: WholeEdge, gutter: number): number => gutterAt[gutter] + upright[gutter].offset(edge.familyId)
  // Below each row.
  const level = Array.from({ length: rows }, () => new Lanes())
  for (const edge of edges) {
    const gutter = gutterOf(edge)
    for (const id of [edge.source, edge.target]) {
      level[rowOf(id)].enter(edge.familyId, portX(id, edge))
      if (gutter !== null) level[rowOf(id)].enter(edge.familyId, laneX(edge, gutter))
    }
  }
  const rowAt: number[] = []
  let height = 52
  for (const [i, lanes] of level.entries()) {
    lanes.sort()
    rowAt[i] = height
    height += CARD_HEIGHT + lanes.depth(36)
  }

  /** The colour that is least used by the families nearby. */
  const rarestAround = (slot: { x: number; y: number }): number => {
    const used = new Array<number>(LINE_COLOURS).fill(0)
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const colour = byId.get(occupied.get(key(slot.x + dx, slot.y + dy)) ?? '')?.colour
      if (colour !== undefined) used[colour] += 1 / (Math.abs(dx) + Math.abs(dy))
    }
    return used.indexOf(Math.min(...used))
  }
  for (const node of nodes) {
    if (node.kind === 'person') node.height = CARD_HEIGHT
    node.x = columnAt[colOf(node.id)] + (CARD_WIDTH - node.width) / 2
    node.y = rowAt[rowOf(node.id)] + (CARD_HEIGHT - node.height) / 2
    if (node.kind === 'family') node.colour = rarestAround(slots.get(node.id)!)
  }
  for (const edge of edges) {
    const a = byId.get(edge.source)!, b = byId.get(edge.target)!
    const laneY = (id: string): number => rowAt[rowOf(id)] + CARD_HEIGHT + ROOM + level[rowOf(id)].offset(edge.familyId)
    const from = { x: portX(a.id, edge), y: a.y + a.height }
    const to = { x: portX(b.id, edge), y: b.y + b.height }
    const y1 = laneY(a.id), y2 = laneY(b.id), gutter = gutterOf(edge)
    const way = gutter === null ? [] : [{ x: laneX(edge, gutter), y: y1 }, { x: laneX(edge, gutter), y: y2 }]
    edge.points = [from, { x: from.x, y: y1 }, ...way, { x: to.x, y: y2 }, to]
  }
  return { width: width + 14, height: height + 14 }
}
