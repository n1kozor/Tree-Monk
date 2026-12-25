import { dateSortKey, readDate } from '@shared/dates'
import type { Family, Person } from '@shared/types'
import { compactWholeGroup } from './wholeTreeCompact'
import { drawLines, type Sizes, type Spot } from './wholeTreeLines'
import { lengthOf, placeUnits } from './wholeTreePlaces'
import { makeUnits, type Unit } from './wholeTreeUnits'

export type WholeDirection = 'TB' | 'LR' | 'compact'

export interface Point {
  x: number
  y: number
}
export interface WholeNode {
  id: string
  refId: string
  kind: 'person' | 'family'
  x: number
  y: number
  width: number
  height: number
  /** Of the lines of a family. */
  colour?: number
}
export interface WholeEdge {
  id: string
  source: string
  target: string
  familyId: string
  childId?: string
  points: Point[]
}
export interface WholeGroup {
  nodes: WholeNode[]
  edges: WholeEdge[]
  width: number
  height: number
}
export interface WholeLayout {
  direction: WholeDirection
  nodes: WholeNode[]
  edges: WholeEdge[]
  width: number
  height: number
  groups: { x: number; y: number; width: number; height: number; count: number }[]
  /** People the families name, but who are not there. */
  missing: number
  /** Whether somebody is their own ancestor. */
  cyclic: boolean
}

const CARD = { width: 240, height: 108 }
/** Around the people of a group; there is a title above them. */
const MARGIN = { x: 32, y: 52 }

const isPlainMarriage = (family: Family): boolean => (family.relationship || 'marriage') === 'marriage'

/** The sign of a marriage has room for the date, and for the kind of any other relationship. */
function signWidth(family: Family): number {
  const date = family.marriageDate ? (readDate(family.marriageDate).end ? 200 : 130) : 0
  return isPlainMarriage(family) ? date || 40 : 142 + (date && date - 40)
}
const SIGN_HEIGHT = 26

/** Everybody exactly once, with couples side by side, their children below them, and a line of
 *  its own for every family. */
export function layoutWholeTree(
  people: Pick<Person, 'id' | 'birthDate'>[],
  families: Family[],
  direction: WholeDirection = 'TB',
  compactColumns = 24
): WholeLayout {
  const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const bornOn = new Map(people.map((p) => [p.id, dateSortKey(p.birthDate)]))
  const born = (id: string): number => bornOn.get(id) ?? Infinity
  const ids = new Set([...people].sort((a, b) => born(a.id) - born(b.id) || byId(a, b)).map((p) => p.id))
  let missing = 0
  const known: { family: Family; from: number }[] = []
  for (const family of new Map(families.map((f) => [f.id, f])).values()) {
    for (const id of new Set([family.husbandId, family.wifeId, ...family.childIds])) if (id && !ids.has(id)) missing++
    // The eldest child on the left. Without dates they stay in the order the family has them in.
    const childIds = [...new Set(family.childIds)].filter((id) => ids.has(id)).sort((a, b) => born(a) - born(b))
    const from = Math.min(dateSortKey(family.marriageDate), ...childIds.map(born))
    known.push({ family: { ...family, childIds }, from })
  }
  known.sort((a, b) => (a.family.marriageOrder ?? 0) - (b.family.marriageOrder ?? 0) || a.from - b.from || byId(a.family, b.family))

  const { units, unitOf, cyclic } = makeUnits(ids, known.map(({ family }) => family))
  const layout = direction === 'compact' ? networkOf(compactColumns, unitOf) : rowsOf(direction, unitOf)
  const groups = connected(units).map((group) => layout(group))
  return { direction, ...arrange(groups), missing, cyclic }
}

/** The units that belong together, the largest group first. */
function connected(units: Unit[]): Unit[][] {
  const seen = new Set<Unit>()
  const groups: Unit[][] = []
  for (const first of units) {
    if (seen.has(first)) continue
    seen.add(first)
    const group = [first]
    for (const unit of group)
      for (const next of [...unit.up.map((link) => link.parents), ...unit.down.map((link) => link.child)])
        if (!seen.has(next)) {
          seen.add(next)
          group.push(next)
        }
    const top = group.reduce((least, unit) => Math.min(least, unit.row), Infinity)
    for (const unit of group) unit.row -= top
    groups.push(group)
  }
  const count = (group: Unit[]): number => group.reduce((sum, unit) => sum + unit.people.length, 0)
  return groups.sort((a, b) => count(b) - count(a))
}

const personNode = (id: string): WholeNode => ({ id: `person:${id}`, refId: id, kind: 'person', x: 0, y: 0, ...CARD })

function edgeOf(family: Family, personId: string, isChild: boolean, points: Point[]): WholeEdge {
  const [source, target] = isChild ? [`family:${family.id}`, `person:${personId}`] : [`person:${personId}`, `family:${family.id}`]
  return { id: `${source}>${target}`, source, target, familyId: family.id, childId: isChild ? personId : undefined, points }
}

/** One row for each generation, or one column. */
function rowsOf(direction: 'TB' | 'LR', unitOf: ReadonlyMap<string, Unit>): (units: Unit[]) => WholeGroup {
  const isDown = direction === 'TB'
  const turn = (width: number, height: number): { along: number; across: number } =>
    isDown ? { along: width, across: height } : { along: height, across: width }
  const card = turn(CARD.width, CARD.height)
  const sizes: Sizes = {
    card: card.along,
    depth: card.across,
    couple: isDown ? 44 : 30,
    gap: isDown ? 36 : 28,
    sign: (family) => turn(signWidth(family), SIGN_HEIGHT)
  }
  return (units) => {
    placeUnits(units, sizes)
    const { signs, lines, rowsAt, depth } = drawLines(units, unitOf, sizes)
    let from = Infinity
    let to = -Infinity
    const reach = (start: number, end: number): void => {
      from = Math.min(from, start)
      to = Math.max(to, end)
    }
    for (const unit of units) reach(unit.at, unit.at + lengthOf(unit, sizes))
    for (const sign of signs) reach(sign.along - sizes.sign(sign.family).along / 2, sign.along + sizes.sign(sign.family).along / 2)
    for (const line of lines) for (const [along] of line.spots) reach(along - 4, along + 4)

    const point = ([along, across]: Spot): Point =>
      isDown
        ? { x: along - from + MARGIN.x, y: across + MARGIN.y }
        : { x: across + MARGIN.x, y: along - from + MARGIN.y }
    const nodes = units.flatMap((unit) =>
      unit.people.map((id, i) => ({
        ...personNode(id),
        ...point([unit.at + i * (sizes.card + sizes.couple), rowsAt[unit.row]])
      }))
    )
    for (const { family, along, across, colour } of signs) {
      const size = sizes.sign(family)
      nodes.push({
        id: `family:${family.id}`,
        refId: family.id,
        kind: 'family',
        ...point([along - size.along / 2, across]),
        width: signWidth(family),
        height: SIGN_HEIGHT,
        colour
      })
    }
    const edges = lines.map(({ family, personId, isChild, spots }) => edgeOf(family, personId, isChild, spots.map(point)))
    const end = point([to, depth])
    return { nodes, edges, width: end.x + MARGIN.x, height: end.y + MARGIN.x }
  }
}

/** Whoever belongs together close to each other, without generations. */
function networkOf(columns: number, unitOf: ReadonlyMap<string, Unit>): (units: Unit[]) => WholeGroup {
  return (units) => {
    const nodes = units.flatMap((unit) => unit.people.map(personNode))
    const edges: WholeEdge[] = []
    for (const unit of units)
      for (const family of unit.families) {
        nodes.push({ id: `family:${family.id}`, refId: family.id, kind: 'family', x: 0, y: 0, width: 170, height: 62 })
        for (const id of new Set([family.husbandId, family.wifeId])) if (id && unitOf.has(id)) edges.push(edgeOf(family, id, false, []))
        for (const id of family.childIds) edges.push(edgeOf(family, id, true, []))
      }
    return { nodes, edges, ...compactWholeGroup(nodes, edges, columns) }
  }
}

/** Puts the groups next to each other on one sheet. */
function arrange(groups: WholeGroup[]): Omit<WholeLayout, 'direction' | 'missing' | 'cyclic'> {
  const area = groups.reduce((sum, g) => sum + (g.width + 48) * (g.height + 48), 0)
  const widest = groups.reduce((most, g) => Math.max(most, g.width), 800)
  const targetWidth = Math.max(widest, Math.sqrt(area * 1.5))
  let x = 32
  let y = 110
  let rowHeight = 0
  let width = 800
  const boxes: WholeLayout['groups'] = []
  for (const group of groups) {
    if (x > 32 && x + group.width > targetWidth + 32) {
      x = 32
      y += rowHeight + 48
      rowHeight = 0
    }
    boxes.push({ x, y, width: group.width, height: group.height, count: group.nodes.filter((n) => n.kind === 'person').length })
    for (const node of group.nodes) {
      node.x += x
      node.y += y
    }
    for (const edge of group.edges) edge.points = edge.points.map((p) => ({ x: p.x + x, y: p.y + y }))
    width = Math.max(width, x + group.width + 32)
    rowHeight = Math.max(rowHeight, group.height)
    x += group.width + 48
  }
  return {
    nodes: groups.flatMap((g) => g.nodes),
    edges: groups.flatMap((g) => g.edges),
    groups: boxes,
    width,
    height: y + rowHeight + 50
  }
}
