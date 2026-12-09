import dagre from '@dagrejs/dagre'
import type { Family, Person } from '@shared/types'
import { compactWholeGroup } from './wholeTreeCompact'

export interface WholeNode { id: string; refId: string; kind: 'person' | 'family'; x: number; y: number; width: number; height: number }
export interface WholeEdge { id: string; source: string; target: string; familyId: string; childId?: string; points: { x: number; y: number }[] }
export interface WholeLayout {
  nodes: WholeNode[]; edges: WholeEdge[]; width: number; height: number
  groups: { x: number; y: number; width: number; height: number; count: number }[]
  missing: number; cyclic: boolean
}
/** A union is a real junction, never a duplicate person or an inferred marriage. */
export function layoutWholeTree(people: Pick<Person, 'id'>[], families: Family[], direction: 'TB' | 'LR' | 'compact' = 'TB', compactColumns = 24): WholeLayout {
  const nodes = new Map<string, WholeNode>()
  const parent = new Map<string, string>()
  const add = (kind: WholeNode['kind'], id: string): string => {
    const key = `${kind}:${id}`
    if (!nodes.has(key)) {
      nodes.set(key, { id: key, refId: id, kind, x: 0, y: 0, width: kind === 'person' ? 240 : 170, height: kind === 'person' ? 108 : 62 })
      parent.set(key, key)
    }
    return key
  }
  const find = (key: string): string => {
    let root = key
    while (parent.get(root) !== root) root = parent.get(root)!
    while (key !== root) { const next = parent.get(key)!; parent.set(key, root); key = next }
    return root
  }
  const edges: WholeEdge[] = []
  let missing = 0
  const link = (source: string, target: string, familyId: string, childId?: string): void => {
    parent.set(find(source), find(target))
    edges.push({ id: `${source}>${target}`, source, target, familyId, childId, points: [] })
  }
  for (const p of [...people].sort((a, b) => a.id.localeCompare(b.id))) add('person', p.id)
  for (const f of [...new Map(families.map(f => [f.id, f])).values()].sort((a, b) => a.id.localeCompare(b.id))) {
    const key = add('family', f.id)
    for (const id of new Set([f.husbandId, f.wifeId].filter((id): id is string => !!id))) {
      if (nodes.has(`person:${id}`)) link(`person:${id}`, key, f.id)
      else missing++
    }
    for (const id of new Set(f.childIds)) {
      if (nodes.has(`person:${id}`)) link(key, `person:${id}`, f.id, id)
      else missing++
    }
  }
  // Detect directed ancestry loops without dropping their people or connections.
  const indegree = new Map([...nodes.keys()].map(id => [id, 0]))
  const outgoing = new Map<string, string[]>()
  for (const e of edges) { indegree.set(e.target, indegree.get(e.target)! + 1); outgoing.set(e.source, [...(outgoing.get(e.source) ?? []), e.target]) }
  const queue = [...indegree].filter(([, n]) => n === 0).map(([id]) => id)
  for (let i = 0; i < queue.length; i++) for (const target of outgoing.get(queue[i]) ?? []) {
    indegree.set(target, indegree.get(target)! - 1)
    if (!indegree.get(target)) queue.push(target)
  }
  const cyclic = queue.length !== nodes.size
  const components = new Map<string, { nodes: WholeNode[]; edges: WholeEdge[]; width: number; height: number }>()
  for (const node of nodes.values()) {
    const root = find(node.id)
    if (!components.has(root)) components.set(root, { nodes: [], edges: [], width: 0, height: 0 })
    components.get(root)!.nodes.push(node)
  }
  for (const edge of edges) components.get(find(edge.source))!.edges.push(edge)
  const groups = [...components.values()].sort((a, b) => b.nodes.length - a.nodes.length || a.nodes[0].id.localeCompare(b.nodes[0].id))
  for (const group of groups) {
    if (direction === 'compact') { Object.assign(group, compactWholeGroup(group.nodes, group.edges, compactColumns)); continue }
    const graph = new dagre.graphlib.Graph().setGraph({ rankdir: direction, ranker: 'tight-tree', nodesep: 36, ranksep: 64, edgesep: 14, marginx: 32, marginy: 52 }).setDefaultEdgeLabel(() => ({}))
    for (const node of group.nodes) graph.setNode(node.id, { width: node.width, height: node.height })
    for (const edge of group.edges) graph.setEdge(edge.source, edge.target)
    dagre.layout(graph)
    for (const node of group.nodes) { const placed = graph.node(node.id); node.x = placed.x - node.width / 2; node.y = placed.y - node.height / 2 }
    for (const edge of group.edges) {
      const source = nodes.get(edge.source)!, target = nodes.get(edge.target)!
      const original: { x: number; y: number }[] = graph.edge(edge.source, edge.target).points
      const vertical = direction === 'TB'
      const forward = vertical ? source.y + source.height <= target.y : source.x + source.width <= target.x
      if (!forward) { edge.points = original; continue }
      // Enter and leave cards perpendicular to their generation row. Diagonal
      // endpoint intersections can otherwise run behind an adjacent spouse.
      // Keep Dagre's intermediate lanes for edges spanning several generations.
      const start = vertical ? { x: source.x + source.width / 2, y: source.y + source.height } : { x: source.x + source.width, y: source.y + source.height / 2 }
      const end = vertical ? { x: target.x + target.width / 2, y: target.y } : { x: target.x, y: target.y + target.height / 2 }
      const stops = [start, ...original.slice(1, -1), end]
      edge.points = [start]
      for (let i = 1; i < stops.length; i++) {
        const a = stops[i - 1], b = stops[i]
        const mid = vertical ? (a.y + b.y) / 2 : (a.x + b.x) / 2
        edge.points.push(vertical ? { x: a.x, y: mid } : { x: mid, y: a.y }, vertical ? { x: b.x, y: mid } : { x: mid, y: b.y }, b)
      }
    }
    group.width = graph.graph().width!; group.height = graph.graph().height!
  }
  const targetWidth = Math.max(800, ...groups.map(g => g.width), Math.sqrt(groups.reduce((sum, g) => sum + (g.width + 48) * (g.height + 48), 0) * 1.5))
  let x = 32, y = 110, rowHeight = 0, width = 800
  const boxes: WholeLayout['groups'] = []
  for (const group of groups) {
    if (x > 32 && x + group.width > targetWidth + 32) { x = 32; y += rowHeight + 48; rowHeight = 0 }
    boxes.push({ x, y, width: group.width, height: group.height, count: group.nodes.filter(n => n.kind === 'person').length })
    for (const node of group.nodes) { node.x += x; node.y += y }
    for (const edge of group.edges) edge.points = edge.points.map(p => ({ x: p.x + x, y: p.y + y }))
    width = Math.max(width, x + group.width + 32); rowHeight = Math.max(rowHeight, group.height); x += group.width + 48
  }
  return { nodes: [...nodes.values()], edges, groups: boxes, width, height: y + rowHeight + 50, missing, cyclic }
}
