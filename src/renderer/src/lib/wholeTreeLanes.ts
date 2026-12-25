/** How many colours the lines of the families have. */
export const LINE_COLOURS = 6
/** Between two parallel lines. */
const LANE = 9
/** Between lines and cards. */
export const ROOM = 16
/** Between the ends of two lines in one lane. */
const APART = 18
/** Between two lines that cross the same room. */
const BESIDE = 8

/** The room between two rows, for the lines that run along them. Whatever has the same key is
 *  one line; every other line gets a lane of its own. */
export class Lanes {
  private readonly lines = new Map<string, { from: number; to: number; lane: number }>()
  /** Where lines come in or go out, by place. */
  private readonly ports = new Map<number, { at: number; key: string }[]>()
  count = 0

  isFree(key: string, at: number): boolean {
    const place = Math.floor(at / BESIDE)
    return [place - 1, place, place + 1].every((near) =>
      (this.ports.get(near) ?? []).every((port) => port.key === key || Math.abs(port.at - at) >= BESIDE)
    )
  }
  /** The place nearest to the given one where the line touches no other. */
  nearest(key: string, near: number, from = -Infinity, to = Infinity): number {
    const start = Math.min(Math.max(near, from), to)
    for (let by = 0; start - by >= from || start + by <= to; by += BESIDE)
      for (const at of [start + by, start - by]) if (at >= from && at <= to && this.isFree(key, at)) return at
    return start
  }
  /** Leads the line to the given place. */
  enter(key: string, at: number): void {
    const place = Math.floor(at / BESIDE)
    const ports = this.ports.get(place)
    if (ports) ports.push({ at, key })
    else this.ports.set(place, [{ at, key }])
    const line = this.lines.get(key)
    if (line) {
      line.from = Math.min(line.from, at)
      line.to = Math.max(line.to, at)
    } else this.lines.set(key, { from: at, to: at, lane: 0 })
  }
  /** Gives each line its lane, once all of them are known. */
  sort(): void {
    const ends: number[] = []
    const lines = [...this.lines.values()].filter(({ from, to }) => to > from).sort((a, b) => a.from - b.from)
    for (const line of lines) {
      const free = ends.findIndex((end) => end + APART < line.from)
      line.lane = free < 0 ? ends.length : free
      ends[line.lane] = line.to
    }
    this.count = ends.length
  }
  /** How far the lane of the line is from the first one. */
  offset(key: string): number {
    return this.lines.get(key)!.lane * LANE
  }
  /** What all lanes together take up, with room on both sides. */
  depth(least = 0): number {
    return Math.max(least, this.count && 2 * ROOM + (this.count - 1) * LANE)
  }
}

/** What stands in a row, and what is left between it. */
export class Shelf {
  private readonly taken: [from: number, to: number][] = []

  take(from: number, to: number): void {
    this.taken.push([from, to])
  }
  /** The middle of the free place nearest to the given one. */
  nearest(near: number, width: number): number {
    const half = width / 2
    let best = Infinity
    let free = -Infinity
    const look = (from: number, to: number): void => {
      if (to - from < width) return
      const at = Math.min(Math.max(near, from + half), to - half)
      if (Math.abs(at - near) < Math.abs(best - near)) best = at
    }
    for (const [from, to] of this.taken.sort((a, b) => a[0] - b[0])) {
      if (from > free) look(free, from)
      free = Math.max(free, to)
      if (free - half > near + Math.abs(best - near)) return best
    }
    look(free, Infinity)
    return best
  }
}
