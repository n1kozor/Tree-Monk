import type { Family, Person, TreeExportPiece } from '@shared/types'
import { escapeXml, fitLabel, svgStyle, type MeasureText } from './familyTemplates'
import { fullName, yearOf } from './utils'
import type { Point, WholeEdge, WholeLayout, WholeNode } from './wholeTree'

/** For the lines of neighbouring families: told apart by the colour-blind, too. */
const COLOURS = ['#2a6fb0', '#c0651a', '#2f8f6b', '#8d55b5', '#8a8a1a', '#c2456a']
const PAPER = '#fafbf9'

/** A line with its corners rounded off. */
function pathOf(points: readonly Point[]): string {
  const toward = (from: Point, to: Point, by: number): string => {
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
    return `${+(from.x + ((to.x - from.x) * by) / length).toFixed(1)} ${+(from.y + ((to.y - from.y) * by) / length).toFixed(1)}`
  }
  return points
    .map((point, i) => {
      const [before, after] = [points[i - 1], points[i + 1]]
      if (!before) return `M ${point.x} ${point.y}`
      if (!after) return `L ${point.x} ${point.y}`
      const half = (to: Point): number => (Math.abs(to.x - point.x) + Math.abs(to.y - point.y)) / 2
      const radius = Math.min(6, half(before), half(after))
      return `L ${toward(point, before, radius)} Q ${point.x} ${point.y} ${toward(point, after, radius)}`
    })
    .join(' ')
}

interface Bridge {
  edge: WholeEdge
  from: Point
  to: Point
}

/** Where the lines from row to row cross the lanes of other families. */
function bridgesOf({ edges, direction }: WholeLayout): Map<string, Bridge[]> {
  const turned = direction === 'LR'
  const along = (p: Point): number => (turned ? p.y : p.x)
  const across = (p: Point): number => (turned ? p.x : p.y)
  /** By how far down it is: what each family takes up of the lane there. */
  const lanes = new Map<number, Map<string, [from: number, to: number]>>()
  const crossing: { edge: WholeEdge; at: number; from: number; to: number }[] = []
  for (const edge of edges)
    for (const [i, b] of edge.points.entries()) {
      const a = edge.points[i - 1]
      if (!a) continue
      if (along(a) === along(b)) {
        const [from, to] = [across(a), across(b)].sort((x, y) => x - y)
        crossing.push({ edge, at: along(a), from, to })
        continue
      }
      const lane = lanes.get(across(a)) ?? new Map<string, [number, number]>()
      const taken = lane.get(edge.familyId) ?? [Infinity, -Infinity]
      lane.set(edge.familyId, [Math.min(taken[0], along(a), along(b)), Math.max(taken[1], along(a), along(b))])
      lanes.set(across(a), lane)
    }
  // Families in one lane never overlap, so whoever begins last before a place is the only one there.
  const sorted = [...lanes]
    .map(([at, lane]) => ({ at, lines: [...lane].map(([id, [from, to]]) => ({ id, from, to })).sort((a, b) => a.from - b.from) }))
    .sort((a, b) => a.at - b.at)

  const bridges = new Map<string, Bridge[]>()
  const seen = new Set<string>()
  for (const { edge, at, from, to } of crossing) {
    const id = `${edge.familyId} ${at} ${from} ${to}`
    if (seen.has(id)) continue
    seen.add(id)
    let first = Infinity
    let last = -Infinity
    for (let i = firstWhere(sorted, (lane) => lane.at > from); i < sorted.length && sorted[i].at < to; i++) {
      const { lines } = sorted[i]
      const line = lines[firstWhere(lines, (l) => l.from >= at) - 1]
      if (!line || line.to <= at || line.id === edge.familyId) continue
      first = Math.min(first, sorted[i].at)
      last = sorted[i].at
    }
    if (last < first) continue
    const point = (depth: number): Point => (turned ? { x: depth, y: at } : { x: at, y: depth })
    const bridge = { edge, from: point(Math.max(from, first - 5)), to: point(Math.min(to, last + 5)) }
    const mine = bridges.get(edge.familyId)
    if (mine) mine.push(bridge)
    else bridges.set(edge.familyId, [bridge])
  }
  return bridges
}

/** The first of a sorted list for which this is true, and for all after it. */
function firstWhere<T>(list: readonly T[], isTrue: (item: T) => boolean): number {
  let low = 0
  let high = list.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (isTrue(list[middle])) high = middle
    else low = middle + 1
  }
  return low
}

export function wholeTreeSvg(
  layout: WholeLayout,
  people: Person[],
  families: Family[],
  options: {
    title: string
    dates: boolean
    places: boolean
    hideLiving: boolean
    family: string
    fontCss: string
    t: (key: string, values?: Record<string, unknown>) => string
    formatDate: (date: string) => string
    measure: MeasureText
  }
): { defs: string; pieces: TreeExportPiece[]; svg: string; minNameSize: number } {
  const { t, measure } = options
  const compact = layout.direction === 'compact'
  const peopleById = new Map(people.map((p) => [p.id, p]))
  const familiesById = new Map(families.map((f) => [f.id, f]))
  const signs = layout.nodes.filter((n) => n.kind === 'family')
  /** Only in the network, where they say which cards belong together. */
  const numberOf = new Map(signs.map((n, i) => [n.refId, i + 1]))
  const colourOf = new Map(signs.map((n) => [n.refId, COLOURS[n.colour ?? 0]]))

  const pieces: TreeExportPiece[] = []
  const add = (x: number, y: number, w: number, h: number, svg: string): void => {
    pieces.push({ x, y, w, h, svg })
  }
  let minNameSize = 18
  const font = `font-family="${escapeXml(options.family)}"`
  const text = (
    value: string,
    at: { x: number; y: number; width: number; height: number },
    { size, bold = false, lines = 1, middle = false }: { size: number; bold?: boolean; lines?: number; middle?: boolean }
  ): string => {
    if (!value.trim()) return ''
    const fit = fitLabel(value, at.width, at.height, size, (s, px) => measure(s, px, bold), lines)
    const x = middle ? at.x + at.width / 2 : at.x
    const rows = fit.lines.map(
      (line, i) => `<tspan x="${x}" y="${at.y + fit.size + i * fit.size * 1.25}">${escapeXml(line)}</tspan>`
    )
    return `<text ${font} font-size="${fit.size}" font-weight="${bold ? 600 : 400}" fill="${bold ? '#163f40' : '#475569'}"${middle ? ' text-anchor="middle"' : ''}>${rows.join('')}</text>`
  }
  const isLiving = (person: Person | undefined): boolean => !!person && !person.deceased && !person.deathDate

  const width = layout.width - 64
  add(
    32,
    18,
    width,
    80,
    text(options.title, { x: 32, y: 18, width, height: 42 }, { size: 30, bold: true }) +
      text(t(compact ? 'whole.compactLegend' : 'whole.legend'), { x: 32, y: 65, width, height: 30 }, { size: 12 })
  )
  layout.groups.forEach((g, i) => {
    const title = t('whole.group', { n: i + 1, count: g.count })
    add(
      g.x,
      g.y,
      g.width,
      g.height,
      `<rect x="${g.x}" y="${g.y}" width="${g.width}" height="${g.height}" rx="12" fill="${PAPER}" stroke="#d5dedb"/>` +
        text(title, { x: g.x + 16, y: g.y + 12, width: g.width - 32, height: 22 }, { size: 12, bold: true })
    )
  })

  const edgesOf = new Map<string, WholeEdge[]>()
  for (const edge of layout.edges) {
    const edges = edgesOf.get(edge.familyId)
    if (edges) edges.push(edge)
    else edgesOf.set(edge.familyId, [edge])
  }
  const kindOf = ({ familyId, childId }: WholeEdge): string => {
    const relation = childId ? familiesById.get(familyId)?.childRelations?.[childId] : undefined
    const kinds = [relation?.father, relation?.mother].filter(Boolean)
    return kinds.map((kind) => t(`board.wizard.v2.type.${kind}`)).join(' / ')
  }
  const line = (d: string, colour: string, dashed: boolean): string =>
    `d="${d}" fill="none" stroke="${colour}" stroke-width="1.8" stroke-linejoin="round"${dashed ? ' stroke-dasharray="6 4"' : ''}`
  const addAround = (points: Point[], svg: string): void => {
    const [left, right] = extent(points.map((p) => p.x))
    const [top, bottom] = extent(points.map((p) => p.y))
    add(left - 5, top - 5, right - left + 10, bottom - top + 10, svg)
  }
  for (const [id, edges] of edgesOf) {
    const colour = colourOf.get(id)!
    const lines = edges.map((edge) => {
      const kind = kindOf(edge)
      const title = kind || t(edge.childId ? 'whole.childLink' : 'whole.partnerLink')
      return `<path data-family-edge="${escapeXml(id)}" ${line(pathOf(edge.points), colour, !!kind)}><title>${escapeXml(title)}</title></path>`
    })
    const arrows = edges.flatMap(({ childId, points }) => {
      if (!compact || !childId) return []
      const { x, y } = points[points.length - 1]
      return `<path data-child-arrow="${escapeXml(id)}" d="M ${x - 4} ${y + 9} L ${x} ${y} L ${x + 4} ${y + 9} Z" fill="${colour}"/>`
    })
    addAround(edges.flatMap((edge) => edge.points), [...lines, ...arrows].join(''))
  }
  // Where a line crosses others, these are interrupted: they are not connected.
  for (const [id, bridges] of bridgesOf(layout)) {
    const path = (list: Bridge[]): string => list.map(({ from, to }) => `M ${from.x} ${from.y} L ${to.x} ${to.y}`).join(' ')
    const special = bridges.filter(({ edge }) => kindOf(edge))
    const usual = bridges.filter(({ edge }) => !kindOf(edge))
    const drawn = [usual, special].map((list, i) => (list.length ? `<path ${line(path(list), colourOf.get(id)!, i === 1)}/>` : ''))
    addAround(
      bridges.flatMap(({ from, to }) => [from, to]),
      `<g pointer-events="none"><path d="${path(bridges)}" stroke="${PAPER}" stroke-width="6"/>${drawn.join('')}</g>`
    )
  }

  const numbersOf = new Map<string, Set<number>>()
  if (compact)
    for (const edge of layout.edges) {
      const id = edge.childId ? edge.target : edge.source
      numbersOf.set(id, (numbersOf.get(id) ?? new Set()).add(numberOf.get(edge.familyId)!))
    }
  const card = (node: WholeNode): string => {
    const { x, y, width: w, height: h } = node
    const person = peopleById.get(node.refId)!
    const hidden = options.hideLiving && isLiving(person)
    const name = hidden ? t('whole.living') : fullName(person) || t('common.unknown')
    const fit = fitLabel(name, w - 24, 46, 18, (value, size) => measure(value, size, true), 2)
    minNameSize = Math.min(minNameSize, fit.size)
    const born = person.birthDate ? `* ${yearOf(person.birthDate)}` : ''
    const died = person.deathDate ? `† ${yearOf(person.deathDate)}` : person.deceased ? '†' : ''
    const dates = hidden || !options.dates ? '' : [born, died].filter(Boolean).join('   ')
    const place = hidden || !options.places ? '' : person.birthPlace || person.deathPlace || ''
    const colour = person.sex === 'M' ? '#3d827d' : person.sex === 'F' ? '#b5727e' : '#7b8490'
    const numbers = [...(numbersOf.get(node.id) ?? [])].sort((a, b) => a - b).join(', ')
    const row = (value: string, top: number, height: number, size: number): string =>
      text(value, { x: x + 12, y: y + top, width: w - 24, height }, { size })
    return (
      `<g data-person="${escapeXml(person.id)}"><title>${escapeXml(name)}</title>` +
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="white" stroke="#b8cbc5"/>` +
      `<path d="M ${x + 8} ${y + 1} H ${x + w - 8}" stroke="${colour}" stroke-width="3"/>` +
      text(name, { x: x + 12, y: y + 10, width: w - 24, height: 46 }, { size: 18, bold: true, lines: 2 }) +
      row(dates, 60, 18, 14) +
      row(place, 82, 18, 11) +
      (numbers && row(`${t('whole.family')}: ${numbers}`, 105, 16, 11)) +
      '</g>'
    )
  }
  const sign = (node: WholeNode): string => {
    const { x, y, width: w, height: h, refId: id } = node
    const family = familiesById.get(id)!
    const colour = colourOf.get(id)!
    const kind = t(`whole.relation.${family.relationship || 'marriage'}`)
    const isMarriage = (family.relationship || 'marriage') === 'marriage'
    const hidden = options.hideLiving && [family.husbandId, family.wifeId].some((p) => p && isLiving(peopleById.get(p)))
    const date = options.dates && !hidden && family.marriageDate ? options.formatDate(family.marriageDate) : ''
    const box = (from: number, width: number, title: string, inside: string): string =>
      `<g data-union="${escapeXml(id)}"><title>${escapeXml(title)}</title>` +
      `<rect x="${from}" y="${y}" width="${width}" height="${h}" rx="${compact ? 16 : h / 2}" fill="white" stroke="${colour}" stroke-width="1.3"/>${inside}</g>`
    if (compact) {
      const label = `${t('whole.family')} ${numberOf.get(id)} · ${kind}`
      return box(
        x,
        w,
        label,
        text(label, { x: x + 10, y: y + 8, width: w - 20, height: 28 }, { size: 11, bold: true, lines: 2 }) +
          text(date, { x: x + 10, y: y + 40, width: w - 20, height: 18 }, { size: 12 })
      )
    }
    const label = [!isMarriage && kind, date].filter(Boolean).join(' · ')
    // Only as wide as what is written on it: the date may be switched off.
    const width = label ? w : Math.min(w, 40)
    const from = x + (w - width) / 2
    const middle = y + h / 2
    const rings = isMarriage ? 26 : 0
    const at = label ? from + 18 : from + width / 2
    return box(
      from,
      width,
      [kind, date].filter(Boolean).join(' · '),
      (isMarriage
        ? `<g fill="none" stroke="${colour}" stroke-width="1.6"><circle cx="${at - 3.5}" cy="${middle}" r="5.5"/><circle cx="${at + 3.5}" cy="${middle}" r="5.5"/></g>`
        : '') +
        text(
          label,
          { x: from + 8 + rings, y: middle - 9, width: width - 18 - rings, height: 18 },
          { size: 13, middle: true }
        )
    )
  }
  for (const node of layout.nodes) add(node.x, node.y, node.width, node.height, node.kind === 'person' ? card(node) : sign(node))

  const defs = svgStyle(options.fontCss)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}"><defs>${defs}</defs><rect width="100%" height="100%" fill="white"/>${pieces.map((p) => p.svg).join('')}</svg>`
  return { defs, pieces, svg, minNameSize }
}

function extent(values: number[]): [number, number] {
  return [values.reduce((a, b) => Math.min(a, b), Infinity), values.reduce((a, b) => Math.max(a, b), -Infinity)]
}
