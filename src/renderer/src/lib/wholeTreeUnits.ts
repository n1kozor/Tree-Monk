import type { Family } from '@shared/types'

/** People who are couples, directly or through one another: they stand side by side. */
export interface Unit {
  people: string[]
  /** The generation, from the top. */
  row: number
  /** Where it begins along its row. */
  at: number
  /** The marriages that are drawn under this unit. */
  families: Family[]
  /** Units of the parents of these people, and of their children. */
  up: Link[]
  down: Link[]
}

/** A child, between the unit of its parents and its own. */
export interface Link {
  family: Family
  childId: string
  parents: Unit
  child: Unit
  /** Not a child, but a partner who has to stand further down. */
  isPartner?: true
}

/** Sorts the families of the tree into units, and the units into generations. Partners and
 *  children stay in the order of the given families. */
export function makeUnits(
  ids: ReadonlySet<string>,
  families: readonly Family[]
): { units: Unit[]; unitOf: ReadonlyMap<string, Unit>; cyclic: boolean } {
  const childrenOf = new Map<string, string[]>()
  for (const { husbandId, wifeId, childIds } of families)
    for (const parent of [husbandId, wifeId])
      if (parent && ids.has(parent))
        for (const child of childIds)
          if (ids.has(child) && child !== parent) childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), child])

  const groupOf = new Map<string, string[]>()
  for (const id of ids) groupOf.set(id, [id])
  const descendsFrom = (above: string[], group: string[]): boolean => {
    const seen = new Set([above])
    for (const each of seen)
      for (const person of each)
        for (const child of childrenOf.get(person) ?? []) {
          const next = groupOf.get(child)!
          if (next === group) return true
          seen.add(next)
        }
    return false
  }
  for (const { husbandId, wifeId } of families) {
    const [a, b] = [husbandId, wifeId].map((id) => (id ? groupOf.get(id) : undefined))
    // Somebody who married a descendant of their own, or of an earlier spouse, cannot stand
    // in one row with them.
    if (!a || !b || a === b || descendsFrom(a, b) || descendsFrom(b, a)) continue
    const [kept, joined] = a.length < b.length ? [b, a] : [a, b]
    for (const id of joined) {
      kept.push(id)
      groupOf.set(id, kept)
    }
  }

  const unitOf = new Map<string, Unit>()
  const units: Unit[] = []
  for (const id of ids) {
    if (unitOf.has(id)) continue
    const unit: Unit = { people: groupOf.get(id)!, row: 0, at: 0, families: [], up: [], down: [] }
    for (const person of unit.people) unitOf.set(person, unit)
    units.push(unit)
  }
  const link = (family: Family, childId: string, parents: Unit, child: Unit, isPartner?: true): void => {
    const made = { family, childId, parents, child, isPartner }
    parents.down.push(made)
    child.up.push(made)
  }
  for (const family of families) {
    const partners = [family.husbandId, family.wifeId].filter((id): id is string => !!id && ids.has(id))
    const children = [...new Set(family.childIds)].filter((id) => ids.has(id))
    let [home, other] = partners.map((id) => unitOf.get(id)!)
    if (other && other !== home) {
      // Partners in different rows: the marriage belongs to the one further down.
      const isAbove = descendsFrom(home.people, other.people)
      if (isAbove) [home, other] = [other, home]
      link(family, partners[isAbove ? 1 : 0], other, home, true)
    }
    if (!home) {
      // Brothers and sisters of whom no parent is known.
      if (!children.length) continue
      home = { people: [], row: 0, at: 0, families: [], up: [], down: [] }
      units.push(home)
    }
    home.families.push(family)
    for (const id of children) link(family, id, home, unitOf.get(id)!)
  }
  for (const unit of units) unit.people = sideBySide(unit)
  return { units, unitOf, cyclic: sortIntoRows(units) }
}

/** Puts partners next to each other: a man with two wives between them. */
function sideBySide({ people, families }: Unit): string[] {
  if (people.length < 2) return people
  const couples = families.filter((f) => people.includes(f.husbandId!) && people.includes(f.wifeId!))
  const partners = new Map(people.map((id) => [id, [] as string[]]))
  for (const { husbandId, wifeId } of couples) {
    partners.get(husbandId!)!.push(wifeId!)
    partners.get(wifeId!)!.push(husbandId!)
  }
  /** Everybody from the given person to the one the most marriages away. */
  const farthest = (from: string): string[] => {
    const before = new Map<string, string | null>([[from, null]])
    let last = from
    for (const id of before.keys()) {
      last = id
      for (const next of partners.get(id)!) if (!before.has(next)) before.set(next, id)
    }
    const path: string[] = []
    for (let id: string | null = last; id; id = before.get(id)!) path.push(id)
    return path
  }
  const row = farthest(farthest(people[0])[0])
  const inRow = new Set(row)
  for (const id of row)
    for (const next of partners.get(id)!)
      if (!inRow.has(next)) {
        inRow.add(next)
        // A third spouse stands behind the second, if there is nobody else at that end.
        const at = row.indexOf(id) + 1
        const isEnd = row.slice(at).every((other) => partners.get(other)!.length === 1)
        row.splice(isEnd ? row.length : at, 0, next)
      }
  // The first marriage on the left, and the husband if there is only one.
  const place = (family: Family): number => row.indexOf(family.husbandId!) + row.indexOf(family.wifeId!)
  const [first] = couples
  const last = couples[couples.length - 1]
  const isTurned =
    place(first) === place(last) ? row.indexOf(first.husbandId!) > row.indexOf(first.wifeId!) : place(first) > place(last)
  return isTurned ? row.reverse() : row
}

/** Gives every unit its generation, with parents above their children and as close to them as
 *  possible. Returns whether somebody is their own ancestor. */
function sortIntoRows(units: Unit[]): boolean {
  const below = new Map<Unit, Unit[]>()
  const above = new Map<Unit, Unit[]>()
  for (const unit of units) {
    below.set(unit, [])
    above.set(unit, [])
  }
  for (const unit of units)
    for (const { child } of unit.down) {
      below.get(unit)!.push(child)
      above.get(child)!.push(unit)
    }

  // First everybody right under their lowest parent …
  const waiting = new Map(units.map((unit) => [unit, above.get(unit)!.length]))
  const ready = units.filter((unit) => !waiting.get(unit))
  let cyclic = false
  const done = new Set<Unit>()
  for (let i = 0; done.size < units.length; i++) {
    if (i === ready.length) {
      // Somebody's own ancestor: begin with whoever waits for the fewest.
      cyclic = true
      const next = units.filter((unit) => !done.has(unit)).reduce((a, b) => (waiting.get(b)! < waiting.get(a)! ? b : a))
      ready.push(next)
    }
    const unit = ready[i]
    if (done.has(unit)) continue
    done.add(unit)
    for (const next of below.get(unit)!) {
      if (done.has(next)) continue
      next.row = Math.max(next.row, unit.row + 1)
      waiting.set(next, waiting.get(next)! - 1)
      if (!waiting.get(next)) ready.push(next)
    }
  }

  // … then whole branches move until they touch the others.
  const branchOf = new Map<Unit, Unit[]>()
  const join = (a: Unit[], b: Unit[]): Unit[] => {
    if (a === b) return a
    const [kept, joined] = a.length < b.length ? [b, a] : [a, b]
    for (const unit of joined) {
      kept.push(unit)
      branchOf.set(unit, kept)
    }
    joined.length = 0
    return kept
  }
  for (const unit of units) branchOf.set(unit, [unit])
  for (const unit of units)
    for (const next of below.get(unit)!) if (next.row === unit.row + 1) join(branchOf.get(unit)!, branchOf.get(next)!)
  const branches = [...new Set(branchOf.values())].sort((a, b) => a.length - b.length)
  while (branches.length) {
    const branch = branches.shift()!
    if (!branch.length) continue
    let down = Infinity
    let up = Infinity
    let children = 0
    let parents = 0
    for (const unit of branch) {
      for (const next of below.get(unit)!)
        if (branchOf.get(next) !== branch && next.row > unit.row) {
          down = Math.min(down, next.row - unit.row - 1)
          children++
        }
      for (const next of above.get(unit)!)
        if (branchOf.get(next) !== branch && next.row < unit.row) {
          up = Math.min(up, unit.row - next.row - 1)
          parents++
        }
    }
    if (!children && !parents) continue
    const move = parents > children ? -up : down
    let all = branch
    for (const unit of branch) unit.row += move
    for (const unit of [...branch]) {
      for (const next of below.get(unit)!) if (next.row === unit.row + 1) all = join(all, branchOf.get(next)!)
      for (const next of above.get(unit)!) if (next.row === unit.row - 1) all = join(all, branchOf.get(next)!)
    }
    const where = branches.findIndex((other) => other.length > all.length)
    const known = branches.indexOf(all)
    if (known < 0) branches.splice(where < 0 ? branches.length : where, 0, all)
  }
  return cyclic
}
