import type { WholeEdge, WholeNode } from './wholeTree'

/** A spatial family network for datasets that are too wide for generation rows.
 * Every card owns a grid cell. Related cards are placed near one another, then
 * local swaps shorten the links. Links use the gutters, never card interiors. */
export function compactWholeGroup(nodes: WholeNode[], edges: WholeEdge[], columns = 24): { width: number; height: number } {
  const cellW = 276, cellH = 164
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
  for (const node of nodes) {
    const slot = slots.get(node.id)!
    if (node.kind === 'person') node.height = 128
    node.x = 32 + (slot.x - minX) * cellW + (240 - node.width) / 2
    node.y = 52 + (slot.y - minY) * cellH + (128 - node.height) / 2
  }
  const ports = new Map(nodes.map(n => [n.id, [] as string[]]))
  for (const edge of edges) { ports.get(edge.source)!.push(edge.id); ports.get(edge.target)!.push(edge.id) }
  const portX = (node: WholeNode, edge: WholeEdge): number => {
    const list = ports.get(node.id)!
    return node.x + node.width / 2 + (list.indexOf(edge.id) - (list.length - 1) / 2) * Math.min(20, (node.width - 30) / list.length)
  }
  for (const edge of edges) {
    const a = byId.get(edge.source)!, b = byId.get(edge.target)!
    const sa = slots.get(a.id)!, sb = slots.get(b.id)!
    const from = { x: portX(a, edge), y: a.y + a.height }
    const to = { x: portX(b, edge), y: b.y + b.height }
    const y1 = 52 + (sa.y - minY) * cellH + 146, y2 = 52 + (sb.y - minY) * cellH + 146
    const laneX = 32 + (sb.x - minX) * cellW - 18
    edge.points = [from, { x: from.x, y: y1 }, { x: laneX, y: y1 }, { x: laneX, y: y2 }, { x: to.x, y: y2 }, to]
  }
  return { width: (Math.max(...xs) - minX) * cellW + 304, height: (Math.max(...ys) - minY) * cellH + 230 }
}
