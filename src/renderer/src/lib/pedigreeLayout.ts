import type { PedigreeCouple } from '@shared/types'
import { elbow } from './elbow'

/** A couple's card: two people, their marriage between them, their children below. */
export const COUPLE_W = 252
export const COUPLE_H = 128
/** From the middle of a card up to the first of the couple, or down to the second. */
const TO_PERSON = 28

/** Ancestors stand to the right of the couple the tree starts from, descendants to the left. */
type Side = 'anc' | 'desc'

export interface CoupleBox {
  couple: PedigreeCouple
  kind: Side
  /** Unlike the couple's id, unique: the ancestors of cousins who married stand here twice. */
  uid: string
  /** The left edge and the middle of the card. */
  x: number
  y: number
}

export interface CoupleLink {
  id: string
  d: string
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface PedigreeDrawing {
  boxes: CoupleBox[]
  links: CoupleLink[]
  width: number
  height: number
}

/** Where a couple leads: from both of them to a child, or from one to the parents. */
interface Way {
  to: CoupleBox
  start: number
}

interface Options {
  colGap: number
  rowGap: number
  margin: number
  /** Whether a couple so many generations away leads on to the next one. */
  opens: (couple: PedigreeCouple, side: Side, generation: number) => boolean
}

/** Places the couples in columns, each midway between the ones it leads to. */
export function layoutPedigree(root: PedigreeCouple, { colGap, rowGap, margin, opens }: Options): PedigreeDrawing {
  const boxes: CoupleBox[] = []
  const joined: (Way & { from: CoupleBox })[] = []
  const seen = new Map<string, number>()
  const free = { anc: 0, desc: 0 }

  const waysOn = (from: PedigreeCouple, side: Side, generation: number): Way[] => {
    if (!opens(from, side, generation)) return []
    const next = (couple: PedigreeCouple | null, start: number): Way[] =>
      couple ? [{ to: place(couple, side, generation + 1), start }] : []
    return side === 'desc'
      ? from.descendants.flatMap((couple) => next(couple, 0))
      : [...next(from.fatherParents, -TO_PERSON), ...next(from.motherParents, TO_PERSON)]
  }
  const middle = (ways: Way[]): number => (ways[0].to.y + ways[ways.length - 1].to.y) / 2

  const place = (couple: PedigreeCouple, kind: Side, generation: number): CoupleBox => {
    const ways = waysOn(couple, kind, generation)
    const times = seen.get(couple.id) ?? 0
    seen.set(couple.id, times + 1)
    const from: CoupleBox = {
      couple,
      kind,
      uid: `${kind}-${couple.id}${times ? `#${times}` : ''}`,
      x: (kind === 'anc' ? generation : -generation) * colGap,
      y: ways.length ? middle(ways) : free[kind]++ * rowGap
    }
    boxes.push(from)
    for (const way of ways) joined.push({ from, ...way })
    return from
  }

  const start = place(root, 'anc', 0)
  const ancestors = boxes.length
  const children = waysOn(root, 'desc', 0)
  for (const way of children) joined.push({ from: start, ...way })
  // The rows of the descendants were counted on their own: the children move to their parents.
  if (children.length) {
    const shift = start.y - middle(children)
    for (const box of boxes.slice(ancestors)) box.y += shift
  }

  let left = Infinity
  let right = -Infinity
  let top = Infinity
  let bottom = -Infinity
  for (const { x, y } of boxes) {
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  for (const box of boxes) {
    box.x += margin - left
    box.y += margin - top + COUPLE_H / 2
  }

  const links = joined.map(({ from, to, start }): CoupleLink => {
    const [x1, x2] = to.kind === 'desc' ? [from.x, to.x + COUPLE_W] : [from.x + COUPLE_W, to.x]
    const y1 = from.y + start
    return {
      id: `${from.uid}>${to.uid}`,
      d: elbow(x1, y1, x2, to.y),
      x0: Math.min(x1, x2),
      y0: Math.min(y1, to.y),
      x1: Math.max(x1, x2),
      y1: Math.max(y1, to.y)
    }
  })
  return { boxes, links, width: right - left + COUPLE_W + margin * 2, height: bottom - top + COUPLE_H + margin * 2 }
}
