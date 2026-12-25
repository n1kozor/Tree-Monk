import type { Family } from '@shared/types'
import { Lanes, LINE_COLOURS, ROOM, Shelf } from './wholeTreeLanes'
import { areNeighbours, familyMiddle, lengthOf, middleOf, type Spacing } from './wholeTreePlaces'
import type { Unit } from './wholeTreeUnits'

/** A place in the drawing: along its row, and across the rows. */
export type Spot = readonly [along: number, across: number]

export interface Sizes extends Spacing {
  /** Of a card, across its row. */
  depth: number
  /** Of the sign of a marriage. */
  sign: (family: Family) => { along: number; across: number }
}

/** The sign of a marriage, below the couple. */
export interface Sign {
  family: Family
  unit: Unit
  /** Its middle. */
  along: number
  /** Where it begins. */
  across: number
  /** Which of the colours its lines have; neighbours in a row have different ones. */
  colour: number
}

export interface Line {
  family: Family
  /** The child, or the partner, it leads to. */
  personId: string
  isChild: boolean
  spots: Spot[]
}

/** Between the edge of a card and the lines that begin or end there. */
const EDGE = 14
/** Between two lines that begin or end at the same card, or between the same couple. */
const NEXT = 12

/**
 * Draws the lines of one connected group, whose units already have their places along the rows.
 * The group consists of layers: the cards of a row, the signs of their marriages, the cards of the
 * next row, and so on. Lines run along the rows only between two layers, where each family
 * has a lane of its own; the more lanes are needed, the further apart the layers are.
 */
export function drawLines(
  units: Unit[],
  unitOf: ReadonlyMap<string, Unit>,
  sizes: Sizes
): { signs: Sign[]; lines: Line[]; rowsAt: number[]; depth: number } {
  const rows = units.reduce((most, unit) => Math.max(most, unit.row + 1), 0)
  const layers = Array.from({ length: 2 * rows }, () => new Shelf())
  /** The room before each layer, and after the last one. */
  const rooms = Array.from({ length: 2 * rows + 1 }, () => new Lanes())
  const cardsOf = (unit: Unit): number => 2 * unit.row
  const signsOf = (unit: Unit): number => 2 * unit.row + 1

  for (const unit of units) layers[cardsOf(unit)].take(unit.at - 6, unit.at + lengthOf(unit, sizes) + 6)
  const signs = placeSigns(units, sizes, layers)
  for (const { family, unit, along } of signs)
    for (const room of [signsOf(unit), signsOf(unit) + 1]) rooms[room].enter(family.id, along)

  /** The nearest place at a card where a line can begin or end. */
  const atCard = (key: string, room: number, unit: Unit, personId: string, near: number): number => {
    const middle = middleOf(unit, personId, sizes)
    const reach = sizes.card / 2 - EDGE
    const at = rooms[room].nearest(key, near, middle - reach, middle + reach)
    rooms[room].enter(key, at)
    return at
  }

  interface Route {
    sign: Sign
    personId: string
    isChild: boolean
    key: string
    /** Before the line reaches the first room. */
    start: { spots?: (gap: number) => Spot[]; layer: number; at: number }
    ways: { room: number; from: number; to: number }[]
    end: number
  }
  const routes: Route[] = []

  /** Leads a line from the lower side of one layer to the upper side of another. */
  const lead = (key: string, from: number, start: number, to: number, end: number): Route['ways'] => {
    const ways: Route['ways'] = []
    let at = start
    const step = to > from ? 1 : -1
    // Upwards it goes only if somebody is their own ancestor, past its own layer first.
    for (let layer = step > 0 ? from + 1 : from; step > 0 ? layer < to : layer >= to; layer += step) {
      const [first, second] = step > 0 ? [layer, layer + 1] : [layer + 1, layer]
      let pass = layers[layer].nearest(end, 12)
      for (let tries = 0; tries < 60 && !(rooms[first].isFree(key, pass) && rooms[second].isFree(key, pass)); tries++)
        pass = layers[layer].nearest(end + (tries % 2 ? -1 : 1) * Math.ceil((tries + 1) / 2) * 9, 12)
      layers[layer].take(pass - 6, pass + 6)
      rooms[first].enter(key, pass)
      rooms[second].enter(key, pass)
      ways.push({ room: first, from: at, to: pass })
      at = pass
    }
    ways.push({ room: to, from: at, to: end })
    return ways
  }

  for (const sign of signs) {
    const { family, unit, along } = sign
    const key = family.id
    for (const personId of new Set([family.husbandId, family.wifeId])) {
      const own = personId && unitOf.get(personId)
      if (!own) continue
      const route = { sign, personId, isChild: false, end: along }
      const middle = middleOf(own, personId, sizes)
      if (own !== unit) {
        // The other partner stands in a row further up, and the line passes everybody in between.
        const far = `${key} ${personId}`
        const at = atCard(far, signsOf(own), own, personId, middle)
        const end = rooms[signsOf(unit)].nearest(far, along + NEXT)
        rooms[signsOf(unit)].enter(far, end)
        const ways = lead(far, cardsOf(own), at, signsOf(unit), end)
        routes.push({ ...route, key: far, start: { layer: cardsOf(own), at }, ways, end })
      } else if (areNeighbours(unit, family)) {
        const gap = familyMiddle(unit, family, sizes)
        // The same two may have been married more than once.
        const same = unit.families.filter((f) => areNeighbours(unit, f) && familyMiddle(unit, f, sizes) === gap)
        const nth = same.indexOf(family) - (same.length - 1) / 2
        const at = gap + nth * Math.min(NEXT, (sizes.couple - 8) / same.length)
        rooms[signsOf(unit)].enter(key, at)
        const side = middle < gap ? 1 : -1
        const spots = (cardAt: number): Spot[] => {
          const half = cardAt + sizes.depth / 2 + nth * NEXT
          return [[middle + (side * sizes.card) / 2, half], [at, half]]
        }
        routes.push({ ...route, key, start: { spots, layer: cardsOf(unit), at }, ways: [{ room: signsOf(unit), from: at, to: along }] })
      } else {
        const at = atCard(key, signsOf(unit), unit, personId, along)
        routes.push({ ...route, key, start: { layer: cardsOf(unit), at }, ways: [{ room: signsOf(unit), from: at, to: along }] })
      }
    }
    for (const { family: of, child, childId, isPartner } of unit.down) {
      if (of !== family || isPartner) continue
      // With two pairs of parents, both lines end beside the middle of the card.
      const parents = child.up.filter((link) => link.childId === childId && !link.isPartner)
      const nth = parents.findIndex((link) => link.family === family) - (parents.length - 1) / 2
      const end = atCard(key, cardsOf(child), child, childId, middleOf(child, childId, sizes) + nth * 2 * NEXT)
      const ways = lead(key, signsOf(unit), along, cardsOf(child), end)
      routes.push({ sign, personId: childId, isChild: true, key, start: { layer: signsOf(unit), at: along }, ways, end })
    }
  }

  // Now that all lines are known, the layers can be set apart.
  for (const room of rooms) room.sort()
  const signDepth = new Map<number, number>()
  for (const { family, unit } of signs)
    signDepth.set(signsOf(unit), Math.max(signDepth.get(signsOf(unit)) ?? 0, sizes.sign(family).across))
  const layerAt: number[] = []
  const roomAt: number[] = []
  let depth = 0
  for (const [i, room] of rooms.entries()) {
    const isBeforeSigns = i % 2 === 1
    const thickness = isBeforeSigns ? (signDepth.get(i) ?? 0) : 0
    const least = isBeforeSigns ? thickness && 12 : i && i < rooms.length - 1 ? 2 * ROOM : 0
    roomAt[i] = depth
    depth += room.depth(least)
    layerAt[i] = depth
    if (i < layers.length) depth += isBeforeSigns ? thickness : sizes.depth
  }
  for (const sign of signs) sign.across = layerAt[signsOf(sign.unit)]
  const lines = routes.map(({ sign, personId, isChild, key, start, ways, end }): Line => {
    const signEnd = sign.across + sizes.sign(sign.family).across
    const spots = start.spots
      ? start.spots(layerAt[start.layer])
      : [[start.at, isChild ? signEnd : layerAt[start.layer] + sizes.depth] as const]
    for (const { room, from, to } of ways) {
      const across = roomAt[room] + ROOM + rooms[room].offset(key)
      if (from !== to) spots.push([from, across], [to, across])
    }
    spots.push([end, layerAt[ways[ways.length - 1].room]])
    return { family: sign.family, personId, isChild, spots }
  })
  return { signs, lines, rowsAt: layerAt.filter((_, i) => i % 2 === 0 && i < layers.length), depth }
}

/** Puts the signs right below the couples, or as near as the others leave room for. */
function placeSigns(units: Unit[], sizes: Sizes, layers: Shelf[]): Sign[] {
  const signs: Sign[] = []
  const inRows: Unit[][] = []
  for (const unit of units) (inRows[unit.row] ??= []).push(unit)
  for (const [row, unitsInRow] of inRows.entries()) {
    const wanted: { family: Family; unit: Unit; near: number; width: number }[] = []
    for (const unit of unitsInRow ?? []) {
      const byPlace = new Map<number, Family[]>()
      for (const family of unit.families) {
        const middle = familyMiddle(unit, family, sizes)
        byPlace.set(middle, [...(byPlace.get(middle) ?? []), family])
      }
      for (const [middle, families] of byPlace) {
        const widths = families.map((family) => sizes.sign(family).along + 10)
        let at = middle - widths.reduce((sum, width) => sum + width, 0) / 2
        for (const [i, family] of families.entries()) {
          wanted.push({ family, unit, near: at + widths[i] / 2, width: widths[i] })
          at += widths[i]
        }
      }
    }
    wanted.sort((a, b) => a.near - b.near)
    const shelf = layers[2 * row + 1]
    const mine = wanted.map(({ family, unit, near, width }) => {
      const along = shelf.nearest(near, width)
      shelf.take(along - width / 2, along + width / 2)
      return { family, unit, along, across: 0, colour: 0 }
    })
    mine.sort((a, b) => a.along - b.along)
    for (const [i, sign] of mine.entries()) sign.colour = (i + 2 * row) % LINE_COLOURS
    signs.push(...mine)
  }
  return signs
}
