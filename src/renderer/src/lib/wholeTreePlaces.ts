import type { Family } from '@shared/types'
import type { Link, Unit } from './wholeTreeUnits'

/** Sizes along a row. */
export interface Spacing {
  card: number
  /** Between two partners. */
  couple: number
  /** Between two units. */
  gap: number
}

export const lengthOf = ({ people }: Unit, { card, couple }: Spacing): number =>
  people.length ? people.length * card + (people.length - 1) * couple : couple

export const middleOf = (unit: Unit, id: string, { card, couple }: Spacing): number =>
  unit.at + unit.people.indexOf(id) * (card + couple) + card / 2

/** Whether nobody stands between the two partners. */
export function areNeighbours({ people }: Unit, { husbandId, wifeId }: Family): boolean {
  const [a, b] = [people.indexOf(husbandId!), people.indexOf(wifeId!)]
  return a >= 0 && b >= 0 && Math.abs(a - b) === 1
}

/** Where along the row the line to the children of a marriage begins. */
export function familyMiddle(unit: Unit, family: Family, spacing: Spacing): number {
  const inside = [family.husbandId, family.wifeId].filter((id): id is string => !!id && unit.people.includes(id))
  if (!inside.length) return unit.at + lengthOf(unit, spacing) / 2
  if (areNeighbours(unit, family)) return inside.reduce((sum, id) => sum + middleOf(unit, id, spacing), 0) / 2
  // Below whoever stands further out, where no other marriage is.
  return Math.max(...inside.map((id) => middleOf(unit, id, spacing)))
}

/** A branch that has been laid out: its units, row by row from left to right. */
class Branch {
  rows = new Map<number, Unit[]>()
  constructor(
    unit: Unit,
    private readonly spacing: Spacing
  ) {
    this.rows.set(unit.row, [unit])
  }
  end(unit: Unit): number {
    return unit.at + lengthOf(unit, this.spacing)
  }
  move(by: number): this {
    if (by) for (const row of this.rows.values()) for (const unit of row) unit.at += by
    return this
  }
  add(other: Branch): this {
    for (const [index, units] of other.rows) {
      const mine = this.rows.get(index)
      if (!mine) this.rows.set(index, units)
      else if (this.end(mine[mine.length - 1]) <= units[0].at) mine.push(...units)
      else if (this.end(units[units.length - 1]) <= mine[0].at) mine.unshift(...units)
      else this.rows.set(index, [...mine, ...units].sort((a, b) => a.at - b.at))
    }
    return this
  }
  /** How far the other branch has to move to stand right of this one in the given rows. */
  rightOf(other: Branch, from: number): number {
    let by = -Infinity
    for (const [index, units] of other.rows) {
      const mine = index >= from && this.rows.get(index)
      if (mine) by = Math.max(by, this.end(mine[mine.length - 1]) + this.spacing.gap - units[0].at)
    }
    return by
  }
  /** The least the other branch has to move, beyond `by`, to fit between the units here. */
  fit(other: Branch, by: number, side: 1 | -1): number {
    const { gap } = this.spacing
    for (;;) {
      let push = 0
      for (const [index, units] of other.rows) {
        const mine = this.rows.get(index)
        if (!mine) continue
        for (const unit of units) {
          const start = unit.at + by - gap
          const end = this.end(unit) + by + gap
          // The first unit here that ends after the other one begins.
          let low = 0
          let high = mine.length
          while (low < high) {
            const mid = (low + high) >> 1
            if (this.end(mine[mid]) > start) high = mid
            else low = mid + 1
          }
          for (let i = low; i < mine.length && mine[i].at < end; i++)
            push = Math.max(push, side > 0 ? this.end(mine[i]) - start : end - mine[i].at)
        }
      }
      if (push < 0.01) return by
      by += side * push
    }
  }
}

/** Gives every unit of one connected group its place along its row: children under their
 *  parents, brothers and sisters in the given order, and nothing on top of anything else. */
export function placeUnits(units: Unit[], spacing: Spacing): void {
  const tree = spanningTree(units)
  const middle = (unit: Unit, family: Family): number => familyMiddle(unit, family, spacing)

  const place = (unit: Unit, from: Unit | null, side: 1 | -1 | 0): Branch => {
    unit.at = -lengthOf(unit, spacing) / 2
    let branch = new Branch(unit, spacing)

    // The children, from left to right.
    const down = unit.down.filter((link) => tree.has(link) && link.child !== from)
    let below: Branch | null = null
    for (const { child } of down) {
      const next = place(child, unit, 0)
      if (!below) below = next
      else below.add(next.move(below.fit(next, below.rightOf(next, unit.row + 1), 1)))
    }
    if (below) {
      const spots = down.map(({ child, childId }) => middleOf(child, childId, spacing))
      const wanted = down.map(({ family }) => middle(unit, family))
      const to =
        side === 0
          ? (Math.min(...wanted) + Math.max(...wanted) - Math.min(...spots) - Math.max(...spots)) / 2
          : // The child one comes from will stand on the other side.
            side > 0
            ? wanted[0] - Math.min(...spots) + spacing.card / 2
            : wanted[0] - Math.max(...spots) - spacing.card / 2
      below.move(to)
      // Parents of the children's partners may stand in this row already.
      const [left, right] = [below.fit(branch, 0, -1), below.fit(branch, 0, 1)]
      branch.move(-left < right ? left : right)
      branch = below.add(branch)
    }

    // The parents of everybody here, each on the side of their child.
    const up = unit.up.filter((link) => tree.has(link) && link.parents !== from)
    const sides: { branch: Branch; side: 1 | -1; by: number }[] = []
    for (const { family, parents, childId } of up) {
      const index = unit.people.indexOf(childId) - (unit.people.length - 1) / 2
      const to: 1 | -1 = index < 0 ? -1 : index > 0 ? 1 : side < 0 ? -1 : 1
      const above = place(parents, unit, to)
      const by = branch.fit(above, middleOf(unit, childId, spacing) - middle(parents, family), to)
      sides.push({ branch: above, side: to, by })
    }
    // Those on the left are placed from the middle outwards, too.
    const lefts = sides.filter((s) => s.side < 0).reverse()
    const rights = sides.filter((s) => s.side > 0)
    const settle = (list: typeof sides, onto: Branch): Branch => {
      for (const s of list) onto = onto.add(s.branch.move(onto.fit(s.branch, s.by, s.side)))
      return onto
    }
    if (lefts.length && rights.length) {
      // Both sides give way to each other by the same amount.
      const [l, r] = [lefts[0], rights[0]]
      l.branch.move(l.by)
      const apart = l.branch.fit(r.branch, r.by, 1) - r.by
      l.branch.move(-l.by)
      l.by = branch.fit(l.branch, l.by - apart / 2, -1)
    }
    return settle(rights, settle(lefts, branch))
  }

  place(middleUnit(units, tree), null, 0)
  for (const unit of units) unit.at = Math.round(unit.at)
}

/** The links along which the group is laid out, without going round in circles: those between
 *  neighbouring rows first. */
function spanningTree(units: Unit[]): Set<Link> {
  const tree = new Set<Link>()
  const reached = new Set([units[0]])
  const waiting: Link[][] = []
  const look = (unit: Unit): void => {
    for (const link of [...unit.up, ...unit.down])
      (waiting[Math.max(0, Math.abs(link.child.row - link.parents.row) - 1)] ??= []).push(link)
  }
  const next: number[] = []
  look(units[0])
  for (;;) {
    const rows = waiting.findIndex((links, i) => links && (next[i] ?? 0) < links.length)
    if (rows < 0) return tree
    const link = waiting[rows][(next[rows] = (next[rows] ?? 0) + 1) - 1]
    const unit = reached.has(link.child) ? link.parents : link.child
    if (reached.has(unit)) continue
    tree.add(link)
    reached.add(unit)
    look(unit)
  }
}

/** The unit with about as much on every side of it. */
function middleUnit(units: Unit[], tree: ReadonlySet<Link>): Unit {
  const nextTo = (unit: Unit): Unit[] => [
    ...unit.up.filter((l) => tree.has(l)).map((l) => l.parents),
    ...unit.down.filter((l) => tree.has(l)).map((l) => l.child)
  ]
  const order: [Unit, Unit | null][] = [[units[0], null]]
  for (const [unit, from] of order) for (const next of nextTo(unit)) if (next !== from) order.push([next, unit])
  const size = new Map(units.map((unit) => [unit, 1]))
  for (const [unit, from] of [...order].reverse()) if (from) size.set(from, size.get(from)! + size.get(unit)!)
  for (let unit = units[0], from: Unit | null = null; ; ) {
    const heavy: Unit | undefined = nextTo(unit).find((next) => next !== from && size.get(next)! > order.length / 2)
    if (!heavy) return unit
    from = unit
    unit = heavy
  }
}
