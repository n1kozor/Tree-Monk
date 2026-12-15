import type { Family, Person } from '@shared/types'
import { fullName, yearOf } from './utils'

export type TemplateId = 'oak' | 'botanical' | 'fan' | 'archive' | 'deco' | 'atlas' | 'cyanotype' | 'chronicle'
type RadialTemplateId = 'botanical' | 'fan' | 'deco' | 'cyanotype'
type RectangularTemplateId = 'oak' | 'archive' | 'atlas' | 'chronicle'
export type TemplatePaper = 'A4' | 'A3' | 'A2' | 'A1'
export const clampGenerations = (value = 4): number => Number.isFinite(value) ? Math.min(8, Math.max(4, Math.floor(value))) : 4
export const TEMPLATE_IDS: TemplateId[] = ['oak', 'botanical', 'fan', 'archive', 'deco', 'atlas', 'cyanotype', 'chronicle']
export const DEFAULT_GENERATIONS: Record<TemplateId, number> = {
  oak: 4, botanical: 7, fan: 5, archive: 5, deco: 7, atlas: 5, cyanotype: 7, chronicle: 5
}
export const isCircularTemplate = (id: TemplateId): boolean => id === 'botanical' || id === 'cyanotype'
export const isLandscapeTemplate = (id: TemplateId): boolean => !isCircularTemplate(id)
const isRadialTemplate = (id: TemplateId): id is RadialTemplateId =>
  id === 'botanical' || id === 'fan' || id === 'deco' || id === 'cyanotype'
export interface AncestorSlot {
  number: number
  person?: Person
}
export interface AncestorResult {
  slots: AncestorSlot[]
  ambiguous: boolean
  cycle: boolean
}

/** Fixed Ahnentafel slots (1, 2/3, 4..7, …). Missing ancestors never
 * collapse a row. A repeated ancestor is valid; only a cycle on this path stops. */
export function templateAncestors(rootId: string, people: Person[], families: Family[], generations = 4): AncestorResult {
  const capacity = 2 ** clampGenerations(generations) - 1
  const byId = new Map(people.map(p => [p.id, p]))
  const asChild = new Map<string, Family[]>()
  for (const family of families) for (const id of family.childIds) {
    const list = asChild.get(id) ?? []
    list.push(family)
    asChild.set(id, list)
  }
  const result: AncestorResult = {
    slots: Array.from({ length: capacity }, (_, i) => ({ number: i + 1 })),
    ambiguous: false,
    cycle: false
  }
  const visit = (id: string | null | undefined, number: number, path: Set<string>): void => {
    if (!id || number > capacity || !byId.has(id)) return
    if (path.has(id)) { result.cycle = true; return }
    result.slots[number - 1].person = byId.get(id)
    if (number * 2 > capacity) return
    const candidates = asChild.get(id) ?? []
    // Prefer a birth family to foster/step/adoptive families. Within equal
    // candidates use a stable id order and disclose the ambiguity in the UI.
    const rank = (f: Family): number => {
      const rel = f.childRelations?.[id]
      return Number(!!rel?.father) + Number(!!rel?.mother)
    }
    const sorted = [...candidates].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id))
    if (sorted.length > 1) result.ambiguous = true
    const family = sorted[0]
    if (!family) return
    const next = new Set(path).add(id)
    visit(family.husbandId, number * 2, next)
    visit(family.wifeId, number * 2 + 1, next)
  }
  visit(rootId, 1, new Set())
  return result
}

export interface LabelBox {
  number: number
  x: number
  y: number
  width: number
  height: number
  fontSize: number
  rotation: number
}

export const templateSize = (id: TemplateId, generations = DEFAULT_GENERATIONS[id]): [number, number] =>
  isCircularTemplate(id) ? [3200, 3200] : id === 'oak' && clampGenerations(generations) === 4 ? [1536, 1024] : id === 'archive' ? [3600, 2545] : [3600, 2400]
export function paperSize(id: TemplateId, paper: TemplatePaper): [number, number] {
  const [short, long] = ({ A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841] })[paper]
  return isCircularTemplate(id) ? [short, long] : [long, short]
}

/** Coordinates calibrated to the bundled, approved artwork. */
export function templateBoxes(_id: 'oak'): LabelBox[] {
    const rows = [
      { y: 852, centers: [768], width: 490, height: 78, size: 32 },
      { y: 657, centers: [469, 1068], width: 300, height: 76, size: 27 },
      { y: 453, centers: [227, 588, 947, 1309], width: 238, height: 68, size: 25 },
      { y: 269, centers: [125, 304, 490, 672, 864, 1043, 1229, 1416], width: 146, height: 63, size: 22 }
    ]
    return rows.flatMap((row, generation) => row.centers.map((x, i) => ({
      number: 2 ** generation + i, x, y: row.y, width: row.width, height: row.height, fontSize: row.size, rotation: 0
    })))
}

export const escapeXml = (text: string): string => text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!)

/**
 * A <style> element for an SVG that must also stand alone as an .svg (XML)
 * file. The embedded font CSS carries the font licences, whose '&' and '<' are
 * markup in XML — a saved .svg then failed to open ("xmlParseEntityRef: no
 * name"). CDATA keeps the text literal both in XML and in inline SVG inside
 * HTML (the PDF/PNG path), where the HTML parser honours CDATA in SVG.
 */
export function svgStyle(css: string | undefined): string {
  return css ? `<style><![CDATA[${css.replace(/]]>/g, ']]]]><![CDATA[>')}]]></style>` : ''
}
const FONT = 'Georgia, "Times New Roman", serif'
const LINE_HEIGHT = 1.25
export type MeasureText = (text: string, size: number, bold: boolean) => number

export function fitLabel(text: string, width: number, height: number, maxSize: number, measure: MeasureText, maxLines = 3): { lines: string[]; size: number } {
  width = Math.max(0.01, width)
  height = Math.max(0.01, height)
  maxSize = Math.max(0.01, maxSize)
  const wrap = (size: number): string[] => {
    const lines: string[] = []
    let line = ''
    for (const word of text.trim().split(/\s+/)) {
      if (measure([line, word].filter(Boolean).join(' '), size, true) <= width) {
        line = [line, word].filter(Boolean).join(' ')
      } else {
        if (line) lines.push(line)
        // Names are indivisible words, including hyphenated compounds. If a
        // word is wider than its cell, the fitting pass reduces the type size.
        line = word
      }
    }
    if (line) lines.push(line)
    return lines
  }
  // Keep every word intact at every size; never strand its last letter.
  const longestWord = Math.max(1, ...text.trim().split(/\s+/).map(word => measure(word, maxSize, true)))
  const preferred = Math.min(maxSize, maxSize * width / longestWord)
  const fits = (lines: string[], size: number): boolean => lines.length <= maxLines &&
    lines.length * size * LINE_HEIGHT <= height && lines.every(line => measure(line, size, true) <= width)
  const initial = wrap(preferred)
  if (fits(initial, preferred)) return { lines: initial, size: preferred }
  // There is no hard four-pixel floor: an unusually long name must not spill
  // into its neighbour. The caller flags small text instead of losing content.
  let low = 0
  let high = preferred
  for (let step = 0; step < 24; step++) {
    const size = (low + high) / 2
    if (fits(wrap(size), size)) low = size
    else high = size
  }
  return { lines: wrap(low), size: low }
}

function datesOf(person: Person): string {
  const birth = yearOf(person.birthDate)
  const death = yearOf(person.deathDate)
  if (!birth && !death) return person.deceased ? '†' : ''
  return `${birth || '?'}–${death || (person.deceased ? '?' : '')}`
}

export interface TemplateRenderOptions {
  template: TemplateId
  background: string
  slots: AncestorSlot[]
  title: string
  subtitle: string
  footerTitle?: string
  showTitle?: boolean
  showTemplateName?: boolean
  showGenerationCount?: boolean
  showDates: boolean
  showUnknown: boolean
  unknown: string
  generations?: number
  fontFamily?: string
  fontCss?: string
  fontScale?: number
}

interface RadialGeometry { cx: number; cy: number; radii: number[]; sweep: number }

/** More room towards the outside, where there are more people in each ring. */
export function radialGeometry(id: RadialTemplateId, generations = 4): RadialGeometry {
  const count = clampGenerations(generations) - 1
  const root = id === 'fan' ? 250 : 235
  const outer = { botanical: 1210, fan: 1460, deco: 1540, cyanotype: 1330 }[id]
  const weights = Array.from({ length: count }, (_, i) => 1 + i * 0.22)
  const sum = weights.reduce((a, b) => a + b, 0)
  const radii = [root]
  weights.forEach(weight => radii.push(radii[radii.length - 1] + (outer - root) * weight / sum))
  return {
    cx: isCircularTemplate(id) ? 1600 : 1800,
    cy: { botanical: 1648, fan: 1890, deco: 1960, cyanotype: 1640 }[id],
    radii,
    sweep: isCircularTemplate(id) ? Math.PI * 2 : Math.PI
  }
}

const point = (cx: number, cy: number, radius: number, angle: number): string =>
  `${(cx + radius * Math.cos(angle)).toFixed(3)} ${(cy + radius * Math.sin(angle)).toFixed(3)}`

/** Reverse lower semicircle paths to keep those labels upright. */
export function labelArc(cx: number, cy: number, radius: number, start: number, end: number, reverse = false): string {
  return `M ${point(cx, cy, radius, reverse ? end : start)} A ${radius} ${radius} 0 ${end - start > Math.PI ? 1 : 0} ${reverse ? 0 : 1} ${point(cx, cy, radius, reverse ? start : end)}`
}

export interface TemplateCell {
  number: number
  x: number
  y: number
  width: number
  height: number
  label: LabelBox
  oakIncoming?: string
}

/** Fixed pedigree positions, independent of which ancestor records are known. */
export function templateCells(template: RectangularTemplateId, generations = template === 'oak' ? 5 : DEFAULT_GENERATIONS[template], options?: { activeNumbers?: ReadonlySet<number> }): TemplateCell[] {
  const count = clampGenerations(generations)
  const cells: TemplateCell[] = []
  if (template === 'oak' && count === 4) {
    return templateBoxes('oak').map(label => ({
      number: label.number, x: label.x - label.width / 2, y: label.y - label.height / 2,
      width: label.width, height: label.height, label
    }))
  }
  if (template === 'oak') return oakCanopyCells(count, options?.activeNumbers)
  if (template === 'atlas') {
    const left = 170
    const top = 470
    const plotWidth = 3260
    const plotHeight = 1700
    const width = Math.min(460, (plotWidth - (count - 1) * 70) / count)
    const pitch = (plotWidth - width) / (count - 1)
    for (let g = 0; g < count; g++) {
      const members = 2 ** g
      const row = plotHeight / members
      const height = Math.min(g === 0 ? 205 : 145, row * 0.76)
      for (let i = 0; i < members; i++) {
        const x = left + g * pitch
        const y = top + (i + 0.5) * row - height / 2
        const padY = Math.min(14, height * 0.1)
        cells.push({
          number: members + i, x, y, width, height,
          label: { number: members + i, x: x + width / 2, y: y + height / 2,
            width: width - 28, height: height - padY * 2,
            fontSize: Math.min(g === 0 ? 58 : 40, height * 0.4), rotation: 0 }
        })
      }
    }
    return cells
  }

  const left = template === 'chronicle' ? 270 : 140
  const plotWidth = 3460 - left
  const top = 465
  const bottom = template === 'archive' ? 2280 : 2170
  const gap = count >= 7 ? 44 : 66
  // Dense generations need tall cells: their names are set vertically, not
  // squeezed into 128 short horizontal labels across the page.
  const weights = Array.from({ length: count }, (_, g) => g < 4 ? 1 : g === 4 ? 1.55 : 1.9)
  const sum = weights.reduce((a, b) => a + b, 0)
  const available = bottom - top - gap * (count - 1)
  let cursor = bottom
  for (let g = 0; g < count; g++) {
    const members = 2 ** g
    const allocation = available * weights[g] / sum
    const pitch = plotWidth / members
    const width = Math.min(g < 2 ? 570 : 430, pitch - Math.min(24, pitch * 0.18))
    const rotated = width < 190
    const height = rotated ? allocation : Math.min(allocation, g === 0 ? 174 : 142)
    const cy = cursor - allocation / 2
    for (let i = 0; i < members; i++) {
      const cx = left + (i + 0.5) * pitch
      const padX = Math.min(15, width * 0.08)
      const padY = Math.min(16, height * 0.1)
      cells.push({
        number: members + i, x: cx - width / 2, y: cy - height / 2, width, height,
        label: { number: members + i, x: cx, y: cy,
          width: rotated ? height - padY * 2 : width - padX * 2,
          height: rotated ? width - padX * 2 : height - padY * 2,
          fontSize: Math.min(g === 0 ? 60 : 42, (rotated ? width : height) * 0.62),
          rotation: rotated ? -90 : 0 }
      })
    }
    cursor -= allocation + gap
  }
  return cells
}

const PALETTES: Record<TemplateId, { ink: string; line: string; accent: string; paper: string; fill: string }> = {
  oak: { ink: '#382c27', line: '#9a7b70', accent: '#7b3541', paper: '#faf1df', fill: '#cbb49d' },
  botanical: { ink: '#263c25', line: '#728565', accent: '#45633b', paper: '#fbfbf4', fill: '#a9bd92' },
  fan: { ink: '#382c27', line: '#9a7b70', accent: '#7b3541', paper: '#faf1df', fill: '#cbb49d' },
  archive: { ink: '#292720', line: '#6f6a5e', accent: '#302c24', paper: '#f5efdf', fill: '#f5efdf' },
  deco: { ink: '#173f43', line: '#a88450', accent: '#93652f', paper: '#f7eedb', fill: '#385d5b' },
  atlas: { ink: '#283b40', line: '#81897d', accent: '#8b4232', paper: '#f6f1e5', fill: '#f6f1e5' },
  cyanotype: { ink: '#f3f5e9', line: '#9cbcca', accent: '#e2eee6', paper: '#174a71', fill: '#dae9e5' },
  chronicle: { ink: '#254d50', line: '#778581', accent: '#a34f36', paper: '#f6efdf', fill: '#e6d3ac' }
}

/** Shallow concave corners echo the panels in the original four-generation oak. */
function oakCartouche(cell: TemplateCell, inset = 0): string {
  const x = cell.x + inset, y = cell.y + inset
  const w = cell.width - inset * 2, h = cell.height - inset * 2
  const r = Math.min(20, w * 0.12, h * 0.12)
  return `M ${x + r} ${y} H ${x + w - r} Q ${x + w - r} ${y + r} ${x + w} ${y + r} V ${y + h - r} Q ${x + w - r} ${y + h - r} ${x + w - r} ${y + h} H ${x + r} Q ${x + r} ${y + h - r} ${x} ${y + h - r} V ${y + r} Q ${x + r} ${y + r} ${x + r} ${y} Z`
}

/** Build only the known tree when possible; fold large pedigrees into canopies. */
function oakCanopyCells(generations: number, activeNumbers?: ReadonlySet<number>): TemplateCell[] {
  const capacity = 2 ** generations - 1
  const active = new Set(Array.from({ length: capacity }, (_, i) => i + 1).filter(n => !activeNumbers || activeNumbers.has(n)))
  if (!active.size) return []
  const cells: TemplateCell[] = []
  const cellByNumber = new Map<number, TemplateCell>()
  const add = (number: number, cx: number, cy: number, width: number, height: number, fontSize: number): TemplateCell => {
    const padX = Math.min(14, width * 0.075), padY = Math.min(12, height * 0.11)
    const cell: TemplateCell = { number, x: cx - width / 2, y: cy - height / 2, width, height,
      label: { number, x: cx, y: cy, width: width - 2 * padX, height: height - 2 * padY, fontSize, rotation: 0 } }
    cells.push(cell)
    cellByNumber.set(number, cell)
    return cell
  }
  const rowCounts = new Map<number, number>()
  let leaves = 0
  let deepest = 0
  for (const n of active) {
    const depth = Math.floor(Math.log2(n))
    rowCounts.set(depth, (rowCounts.get(depth) ?? 0) + 1)
    deepest = Math.max(deepest, depth)
    if (!active.has(n * 2) && !active.has(n * 2 + 1)) leaves++
  }
  const dense = Math.max(...rowCounts.values()) > 16 || leaves > 20 || !active.has(1)
  if (!dense) {
    const weights = new Map<number, number>()
    const weight = (n: number): number => {
      if (!active.has(n)) return 0
      if (!weights.has(n)) weights.set(n, Math.max(1, weight(n * 2) + weight(n * 2 + 1)))
      return weights.get(n)!
    }
    const place = (n: number, left: number, right: number): void => {
      if (!active.has(n)) return
      const g = Math.floor(Math.log2(n))
      const cy = deepest ? 2077 - g * 1627 / deepest : 2077
      const width = Math.min(g === 0 ? 640 : g === 1 ? 540 : g === 2 ? 440 : 320, right - left - 18)
      add(n, (left + right) / 2, cy, width, g === 0 ? 166 : g === 1 ? 140 : g === 2 ? 128 : 116, g === 0 ? 56 : g === 1 ? 40 : g === 2 ? 34 : 29)
      const father = weight(n * 2), mother = weight(n * 2 + 1)
      if (!father && !mother) return
      const middle = left + (right - left) * father / (father + mother)
      if (father) place(n * 2, left, middle)
      if (mother) place(n * 2 + 1, middle, right)
    }
    place(1, 140, 3460)
  } else {
    // Eight branches form four columns and two canopy levels. Each small tree
    // reserves its own root row, then alternates horizontal / vertical splits.
    // Four remaining steps need 756 x 608, fitting 31 horizontal 180 x 50 panels.
    const measure = (remaining: number): { width: number; height: number } => {
      if (!remaining) return { width: 180, height: 50 }
      const child = measure(remaining - 1)
      return remaining % 2 === 0
        ? { width: child.width * 2 + 12, height: child.height + 62 }
        : { width: child.width, height: child.height * 2 + 74 }
    }
    const remaining = generations - 4
    const groupSize = measure(remaining)
    const scaleX = 756 / groupSize.width
    const scaleY = 608 / groupSize.height
    const groupFontSize = generations <= 6 ? 32 : generations === 7 ? 27 : 23
    const subtree = (n: number, remaining: number, x: number, y: number): TemplateCell => {
      const box = measure(remaining)
      const root = add(n, x + box.width * scaleX / 2, y + (box.height - 25) * scaleY,
        180 * scaleX, 50 * scaleY, groupFontSize)
      if (!remaining) return root
      const childSize = measure(remaining - 1)
      const horizontal = remaining % 2 === 0
      const father = subtree(n * 2, remaining - 1, x, y)
      const mother = subtree(n * 2 + 1, remaining - 1,
        horizontal ? x + (childSize.width + 12) * scaleX : x,
        horizontal ? y : y + (childSize.height + 12) * scaleY)
      const sx = root.x + root.width / 2, sy = root.y
      const junction = sy - 6 * scaleY
      for (const parent of [father, mother]) {
        const px = parent.x + parent.width / 2, py = parent.y + parent.height
        parent.oakIncoming = !horizontal && parent === father
          ? `M ${sx} ${sy} V ${junction} H ${x - 6 * scaleX} V ${py + 6 * scaleY} H ${px} V ${py}`
          : `M ${sx} ${sy} V ${junction} H ${px} V ${py}`
      }
      return root
    }
    add(1, 1800, 2077, 640, 166, 56)
    for (let i = 0; i < 2; i++) add(2 + i, 970 + i * 1660, 1880, 500, 120, 40)
    for (let i = 0; i < 4; i++) add(4 + i, 555 + i * 830, 1690, 360, 110, 34)
    for (let i = 0; i < 8; i++) {
      const column = Math.floor(i / 2)
      const top = i % 2 ? 990 : 350
      const cx = 555 + column * 830
      const parent = subtree(8 + i, remaining, cx - 378, top)
      const child = cellByNumber.get(Math.floor((8 + i) / 2))!
      const sx = child.x + child.width / 2, sy = child.y
      const px = parent.x + parent.width / 2, py = parent.y + parent.height
      parent.oakIncoming = i % 2 === 0
        ? `M ${sx} ${sy} V ${sy - 20} H ${140 + column * 830 + 16} V 974 H ${px} V ${py}`
        : `M ${sx} ${sy} V ${py}`
    }
  }
  return cells.filter(cell => active.has(cell.number)).sort((a, b) => a.number - b.number)
}

/** The illustration supplies the oak; these light lines clarify actual kinship. */
function oakBranches(cells: TemplateCell[]): string {
  const byNumber = new Map(cells.map(cell => [cell.number, cell]))
  let paths = ''
  for (const parent of cells) {
    const child = byNumber.get(Math.floor(parent.number / 2))
    if (!child) continue
    const x1 = child.x + child.width / 2, y1 = child.y
    const x2 = parent.x + parent.width / 2, y2 = parent.y + parent.height
    const rise = y1 - y2
    const route = parent.oakIncoming ?? `M ${x1} ${y1} C ${x1} ${y1 - rise * 0.55} ${x2} ${y2 + rise * 0.55} ${x2} ${y2}`
    paths += `<path data-child="${child.number}" data-parent="${parent.number}" d="${route}" fill="none" stroke="#76674c" stroke-width="1.5" stroke-opacity="0.75" stroke-linejoin="round"/>`
  }
  return paths
}

/** SVG text stays selectable/sharp in PDFs; user content is always escaped. */
export function renderTemplateSvg(options: TemplateRenderOptions, measure: MeasureText): { svg: string; smallText: boolean } {
  const { template, background } = options
  const generations = clampGenerations(options.generations ?? DEFAULT_GENERATIONS[template])
  const classicOak = template === 'oak' && generations === 4
  const dynamicOak = template === 'oak' && !classicOak
  const [width, height] = templateSize(template, generations)
  const font = options.fontFamily ? `'${options.fontFamily}'` : FONT
  const fontScale = Math.min(1.35, Math.max(0.75, options.fontScale ?? 1))
  const { ink, line, accent, paper, fill } = PALETTES[template]
  let smallText = false
  let definitions = ''
  let geometry = ''
  let labels = ''
  const straightLabel = (box: LabelBox): string => {
    const person = options.slots[box.number - 1]?.person
    if (!person && !options.showUnknown) return ''
    const name = person ? fullName(person) || options.unknown : options.unknown
    const dates = person && options.showDates ? datesOf(person) : ''
    const opening = `<g data-slot="${box.number}" transform="translate(${box.x} ${box.y}) rotate(${box.rotation})" fill="${ink}"><title>${escapeXml(name)}</title>`
    // On the narrow upright cells, one vertical line of name + smaller dates
    // uses the available paper far better than two tiny side-by-side lines.
    if (box.rotation && box.height < 50) {
      const preferred = Math.min(box.fontSize * fontScale, box.height / 1.35)
      const advance = (size: number): number => measure(name, size, true) +
        (dates ? size * 0.55 + measure(dates, size * 0.68, false) : 0)
      const size = Math.min(preferred, preferred * box.width * 0.97 / Math.max(0.01, advance(preferred)))
      if (person && size < 18) smallText = true
      return `${opening}<text text-anchor="middle" font-size="${size}" y="${size * 0.32}" font-weight="600"><tspan>${escapeXml(name)}</tspan>${dates ? `<tspan dx="${size * 0.55}" font-size="${size * 0.68}" font-weight="400">${escapeXml(dates)}</tspan>` : ''}</text></g>`
    }
    const dateLimit = Math.min(classicOak ? 18 : 34, box.fontSize * fontScale * 0.68, box.height * 0.22)
    const fitted = fitLabel(name, box.width, box.height - (dates ? dateLimit * 1.5 : 0), box.fontSize * fontScale, measure)
    const preferredDate = Math.min(dateLimit, fitted.size * 0.68)
    const dateSize = dates ? Math.min(preferredDate, preferredDate * box.width * 0.97 / Math.max(0.01, measure(dates, preferredDate, false))) : 0
    if (person && (fitted.size < (classicOak ? 13 : 18) || (dates && dateSize < (classicOak ? 8 : 11)))) smallText = true
    const lineHeight = fitted.size * LINE_HEIGHT
    const total = fitted.lines.length * lineHeight + (dates ? dateSize * 1.5 : 0)
    const first = -total / 2 + fitted.size * 0.98
    return `${opening}
      <text text-anchor="middle" font-size="${fitted.size}" font-weight="600">${fitted.lines.map((line, i) => `<tspan x="0" y="${first + i * lineHeight}">${escapeXml(line)}</tspan>`).join('')}</text>
      ${dates ? `<text text-anchor="middle" font-size="${dateSize}" y="${-total / 2 + fitted.lines.length * lineHeight + dateSize * 0.98}">${escapeXml(dates)}</text>` : ''}
    </g>`
  }
  if (classicOak) {
    labels = templateBoxes('oak').map(straightLabel).join('')
  } else if (isRadialTemplate(template)) {
    const { cx, cy, radii, sweep } = radialGeometry(template, generations)
    for (let g = 1; g < generations; g++) {
      const count = 2 ** g
      const inner = radii[g - 1]
      const outer = radii[g]
      const band = outer - inner
      const step = sweep / count
      const margin = Math.min(0.035, step * 0.09)
      for (let i = 0; i < count; i++) {
        const number = count + i
        const start = -Math.PI + i * step
        const end = start + step
        const midAngle = (start + end) / 2
        const shape = `${labelArc(cx, cy, outer, start, end)} L ${point(cx, cy, inner, end)} A ${inner} ${inner} 0 0 0 ${point(cx, cy, inner, start)} Z`
        geometry += `<path data-sector="${number}" d="${shape}" fill="${fill}" fill-opacity="${template === 'deco' ? i % 2 ? 0.045 : 0.11 : i % 2 ? 0.035 : 0.09}" stroke="${line}" stroke-width="${template === 'cyanotype' ? 1.5 : 1.3}"/>`
        const person = options.slots[number - 1]?.person
        if (!person && !options.showUnknown) continue
        const name = person ? fullName(person) || options.unknown : options.unknown
        const dates = person && options.showDates ? datesOf(person) : ''
        const safeWidth = (inner + 12) * (step - 2 * margin)
        const preferred = Math.min(50, band / 2.8, safeWidth * 0.34) * fontScale
        const dateLimit = Math.min(30, preferred * 0.68)
        const fitted = fitLabel(name, safeWidth, band - 22 - (dates ? dateLimit * 1.6 : 0), preferred, measure, 6)
        const dateSize = Math.min(dateLimit, fitted.size * 0.68)
        if (person && fitted.size < 22) smallText = true
        const lineHeight = fitted.size * LINE_HEIGHT
        const total = fitted.lines.length * lineHeight + (dates ? dateSize * 1.45 : 0)
        const reverse = isCircularTemplate(template) && Math.sin(midAngle) > 0
        const middle = (inner + outer) / 2
        const first = reverse ? middle - total / 2 + fitted.size * 0.85 : middle + total / 2 - fitted.size * 0.85
        const direction = reverse ? 1 : -1
        const curvedLine = (text: string, radius: number, size: number, suffix: string, bold: boolean): string => {
          const id = `tm-${template}-${number}-${suffix}`
          definitions += `<path id="${id}" d="${labelArc(cx, cy, radius, start + margin, end - margin, reverse)}"/>`
          // Use this line's actual radius, measuring at the intended size to
          // avoid rounding errors from measuring fonts at a single pixel.
          const available = radius * (step - 2 * margin) * 0.96
          const fittedSize = Math.min(size, size * available / Math.max(0.01, measure(text, size, bold)))
          if (person && fittedSize < (bold ? 22 : 13)) smallText = true
          return `<text font-size="${fittedSize}" font-weight="${bold ? 600 : 400}" text-anchor="middle"><textPath href="#${id}" startOffset="50%">${escapeXml(text)}</textPath></text>`
        }
        const dateRadius = middle + direction * (-total / 2 + fitted.lines.length * lineHeight + dateSize * 0.95)
        labels += `<g data-slot="${number}" fill="${ink}"><title>${escapeXml(name)}</title>${fitted.lines.map((text, index) => curvedLine(text, first + direction * index * lineHeight, fitted.size, String(index), true)).join('')}${dates ? curvedLine(dates, dateRadius, dateSize, 'date', false) : ''}</g>`
      }
    }
    const outer = radii[radii.length - 1]
    geometry += isCircularTemplate(template)
      ? `<circle cx="${cx}" cy="${cy}" r="${outer}" fill="none" stroke="${accent}" stroke-width="3"/>`
      : `<path d="${labelArc(cx, cy, outer, -Math.PI, 0)}" fill="none" stroke="${accent}" stroke-width="4"/>`
    if (template === 'deco') {
      geometry += `<path d="${labelArc(cx, cy, outer + 14, -Math.PI, 0)}" fill="none" stroke="${accent}" stroke-width="1.5"/><path d="M ${cx - outer - 14} ${cy + 18} H ${cx - radii[0] - 24} M ${cx + radii[0] + 24} ${cy + 18} H ${cx + outer + 14}" fill="none" stroke="${accent}" stroke-width="3"/>`
    }
    geometry += `<circle data-root="1" cx="${cx}" cy="${cy}" r="${radii[0]}" fill="${paper}" stroke="${accent}" stroke-width="3"/><circle cx="${cx}" cy="${cy}" r="${radii[0] - 12}" fill="none" stroke="${line}" stroke-width="1"/>`
    labels += straightLabel({ number: 1, x: cx, y: cy, width: radii[0] * 1.55, height: radii[0] * 1.2, fontSize: 64, rotation: 0 })
  } else {
    const activeNumbers = dynamicOak && !options.showUnknown
      ? new Set(options.slots.filter(slot => slot.person).map(slot => slot.number)) : undefined
    const cells = templateCells(template, generations, { activeNumbers })
    const byNumber = new Map(cells.map(cell => [cell.number, cell]))
    if (dynamicOak) geometry += oakBranches(cells)
    if (!dynamicOak) for (const child of cells) {
      for (const number of [child.number * 2, child.number * 2 + 1]) {
        const parent = byNumber.get(number)
        if (!parent) continue
        const x1 = template === 'atlas' ? child.x + child.width : child.x + child.width / 2
        const y1 = template === 'atlas' ? child.y + child.height / 2 : child.y
        const x2 = template === 'atlas' ? parent.x : parent.x + parent.width / 2
        const y2 = template === 'atlas' ? parent.y + parent.height / 2 : parent.y + parent.height
        const path = template === 'atlas'
          ? `M ${x1} ${y1} H ${(x1 + x2) / 2} V ${y2} H ${x2}`
          : `M ${x1} ${y1} V ${(y1 + y2) / 2} H ${x2} V ${y2}`
        geometry += `<path data-child="${child.number}" data-parent="${parent.number}" d="${path}" fill="none" stroke="${line}" stroke-width="${template === 'chronicle' ? 2.2 : 1.4}"/>`
      }
    }
    for (const cell of cells) {
      if (dynamicOak) {
        // Keep simple physical bounds available to preview/export checks while
        // the visible panel itself has engraved, concave cartouche corners.
        geometry += `<rect data-cell="${cell.number}" x="${cell.x}" y="${cell.y}" width="${cell.width}" height="${cell.height}" fill="none" pointer-events="none"/><path data-oak-panel="${cell.number}" d="${oakCartouche(cell)}" fill="#fbf6e8" stroke="#796448" stroke-width="${cell.width > 100 ? 1.6 : 0.9}"/>`
        if (cell.width > 80 && cell.height > 55) {
          geometry += `<path d="${oakCartouche(cell, 5)}" fill="none" stroke="#b6a58a" stroke-width="0.7"/>`
        }
        labels += straightLabel(cell.label)
        continue
      }
      const generation = Math.floor(Math.log2(cell.number))
      const maternal = cell.number >= 2 ** generation * 1.5
      const cellAccent = template === 'chronicle' ? cell.number === 1 ? '#b7983f' : maternal ? '#254d50' : '#a34f36' : accent
      geometry += `<rect data-cell="${cell.number}" x="${cell.x}" y="${cell.y}" width="${cell.width}" height="${cell.height}" fill="${paper}" fill-opacity="${template === 'archive' ? 0.78 : 0.94}" stroke="${template === 'chronicle' ? 'none' : line}" stroke-width="${cell.number === 1 ? 2.4 : 1.2}"/>`
      if (template === 'archive' && cell.width > 240) {
        geometry += `<rect x="${cell.x + 5}" y="${cell.y + 5}" width="${cell.width - 10}" height="${cell.height - 10}" fill="none" stroke="${line}" stroke-width="0.7"/>`
      } else if (template === 'chronicle') {
        geometry += `<path d="M ${cell.x} ${cell.y + cell.height} H ${cell.x + cell.width}" stroke="${cellAccent}" stroke-width="${cell.width < 40 ? 2 : 4}"/>`
      } else if (template === 'atlas' && cell.height > 55) {
        geometry += `<path d="M ${cell.x + 8} ${cell.y + 8} H ${cell.x + 30} M ${cell.x + 8} ${cell.y + 8} V ${cell.y + 26}" fill="none" stroke="${accent}" stroke-width="2"/>`
      }
      labels += straightLabel(cell.label)
    }
  }
  const textPanel = (text: string, x: number, cy: number, maxWidth: number, maxHeight: number, size: number, bold: boolean, role: string, anchor = 'middle'): string => {
    if (!text.trim()) return ''
    const fit = fitLabel(text, maxWidth, maxHeight, size, (value, pixels) => measure(value, pixels, bold), 2)
    const first = cy - fit.lines.length * fit.size * LINE_HEIGHT / 2 + fit.size * 0.98
    return `<text data-${role}="true" text-anchor="${anchor}" font-size="${fit.size}" font-weight="${bold ? 600 : 400}" fill="${ink}">${fit.lines.map((value, i) => `<tspan x="${x}" y="${first + i * fit.size * LINE_HEIGHT}">${escapeXml(value)}</tspan>`).join('')}</text>`
  }
  const headingCy = isCircularTemplate(template) ? 148 : classicOak ? 54 : dynamicOak ? 145 : template === 'archive' ? 260 : template === 'deco' ? 145 : 222
  const headingWidth = classicOak ? 860 : dynamicOak ? 2050 : template === 'cyanotype' ? 1700 : isCircularTemplate(template) ? 2440 : template === 'chronicle' ? 2900 : 2860
  const heading = options.showTitle === false ? '' : textPanel(options.title, template === 'chronicle' ? 280 : width / 2,
    headingCy, headingWidth, classicOak ? 58 : dynamicOak ? 150 : template === 'deco' ? 110 : 154, classicOak ? 38 : template === 'chronicle' ? 96 : 82,
    true, 'heading', template === 'chronicle' ? 'start' : 'middle')
  let footer = ''
  if (template !== 'oak') {
    const footerCy = isCircularTemplate(template) ? 3080 : template === 'archive' ? 2410 : 2300
    const footerWidth = isCircularTemplate(template) ? 2320 : 2860
    const hasStyle = options.showTemplateName !== false && !!options.footerTitle?.trim()
    const hasCount = options.showGenerationCount !== false && !!options.subtitle.trim()
    if (hasStyle) footer += textPanel(options.footerTitle!, width / 2, footerCy - (hasCount ? 21 : 0), footerWidth, 40, 27, true, 'footer-title')
    if (hasCount) footer += textPanel(options.subtitle, width / 2, footerCy + (hasStyle ? 22 : 0), footerWidth, 43, hasStyle ? 25 : 34, false, 'footer-subtitle')
  }
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(options.title)}" style="font-family:${escapeXml(font)};display:block;width:100%;height:100%"><defs>${svgStyle(options.fontCss)}${definitions}</defs><image href="${escapeXml(background)}" width="${width}" height="${height}"/>${geometry}${heading}${labels}${footer}</svg>`,
    smallText
  }
}

export function browserTextMeasure(family?: string): MeasureText {
  const context = document.createElement('canvas').getContext('2d')!
  return (text, size, bold) => {
    context.font = `${bold ? 600 : 400} ${size}px ${family ? `'${family}'` : FONT}`
    return context.measureText(text).width
  }
}

/** Standard paper with a 10 mm safe margin, identically framed in preview/export. */
export function templatePageSvg(svg: string, id: TemplateId, paper: TemplatePaper): string {
  const [w, h] = paperSize(id, paper)
  const inner = svg.replace('<svg ', `<svg x="10" y="10" width="${w - 20}" height="${h - 20}" `)
    .replace('display:block;width:100%;height:100%', 'display:block')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" style="display:block;width:100%;height:auto"><rect width="${w}" height="${h}" fill="white"/>${inner}</svg>`
}

export function templateHtml(pageSvg: string, id: TemplateId, paper: TemplatePaper, title: string): string {
  const [w, h] = paperSize(id, paper)
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'"><title>${escapeXml(title)}</title><style>
    @page { size: ${w}mm ${h}mm; margin: 0; background: white; }
    html,body { margin:0; padding:0; background:white; color-scheme:light; }
    body > svg { width:${w}mm !important; height:${h - 0.2}mm !important; display:block; }
    * { print-color-adjust:exact; -webkit-print-color-adjust:exact; }
  </style></head><body>${pageSvg}</body></html>`
}
