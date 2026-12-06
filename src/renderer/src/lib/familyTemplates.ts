import type { Family, Person } from '@shared/types'
import { fullName, yearOf } from './utils'

export type TemplateId = 'oak' | 'botanical' | 'fan'
export type TemplatePaper = 'A4' | 'A3' | 'A2' | 'A1'
export const clampGenerations = (value = 4): number => Number.isFinite(value) ? Math.min(8, Math.max(4, Math.floor(value))) : 4
export const TEMPLATE_IDS: TemplateId[] = ['oak', 'botanical', 'fan']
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

export const templateSize = (id: TemplateId): [number, number] => id === 'botanical' ? [3200, 3200] : id === 'fan' ? [3600, 2400] : [1536, 1024]
export function paperSize(id: TemplateId, paper: TemplatePaper): [number, number] {
  const [short, long] = ({ A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841] })[paper]
  return id === 'botanical' ? [short, long] : [long, short]
}

/** Coordinates calibrated to the bundled, approved artwork. */
export function templateBoxes(id: TemplateId): LabelBox[] {
  if (id === 'oak') {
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
  if (id === 'botanical') {
    const boxes: LabelBox[] = [{ number: 1, x: 626, y: 646, width: 210, height: 120, fontSize: 30, rotation: 0 }]
    const rings = [
      { radius: 177, width: 150, height: 50, font: 21 },
      { radius: 291, width: 180, height: 70, font: 25 },
      { radius: 432, width: 230, height: 85, font: 25 }
    ]
    rings.forEach((ring, g) => {
      const count = 2 ** (g + 1)
      for (let i = 0; i < count; i++) {
        const angle = -180 + (i + 0.5) * 360 / count
        let rotation = angle + 90
        if (rotation > 90) rotation -= 180
        boxes.push({ number: count + i, x: 626 + ring.radius * Math.cos(angle * Math.PI / 180), y: 646 + ring.radius * Math.sin(angle * Math.PI / 180), width: ring.width, height: ring.height, fontSize: ring.font, rotation })
      }
    })
    return boxes
  }
  const boxes: LabelBox[] = [{ number: 1, x: 768, y: 785, width: 230, height: 140, fontSize: 32, rotation: 0 }]
  const rings = [
    { radius: 224, width: 220, height: 95, font: 27 },
    { radius: 375, width: 230, height: 100, font: 26 },
    { radius: 538, width: 177, height: 110, font: 25 }
  ]
  rings.forEach((ring, g) => {
    const count = 2 ** (g + 1)
    for (let i = 0; i < count; i++) {
      const angle = -180 + (i + 0.5) * 180 / count
      boxes.push({ number: count + i, x: 768 + ring.radius * Math.cos(angle * Math.PI / 180), y: 800 + ring.radius * Math.sin(angle * Math.PI / 180), width: ring.width, height: ring.height, fontSize: ring.font, rotation: angle + 90 })
    }
  })
  return boxes
}

export const escapeXml = (text: string): string => text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!)
const FONT = 'Georgia, "Times New Roman", serif'
export type MeasureText = (text: string, size: number, bold: boolean) => number

export function fitLabel(text: string, width: number, height: number, maxSize: number, measure: MeasureText, maxLines = 3): { lines: string[]; size: number } {
  const wrap = (size: number): string[] => {
    const lines: string[] = []
    let line = ''
    for (const word of text.trim().split(/\s+/)) {
      if (measure([line, word].filter(Boolean).join(' '), size, true) <= width) {
        line = [line, word].filter(Boolean).join(' ')
      } else {
        if (line) lines.push(line)
        line = ''
        // Even an unbroken long surname must stay inside its cell.
        for (const ch of Array.from(word)) {
          if (line && measure(line + ch, size, true) > width) { lines.push(line); line = '' }
          line += ch
        }
      }
    }
    if (line) lines.push(line)
    return lines
  }
  // Prefer complete words to chopping an ordinary surname across several
  // lines. Very long compounds may still wrap, rather than becoming illegible.
  const longestWord = Math.max(1, ...text.trim().split(/\s+/).map(word => measure(word, maxSize, true)))
  let size = Math.min(maxSize, Math.max(maxSize * 0.55, maxSize * width / longestWord))
  let lines = wrap(size)
  while (size > 4 && (lines.length > maxLines || lines.length * size * 1.15 > height)) {
    size -= 0.5
    lines = wrap(size)
  }
  return { lines, size }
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
export function radialGeometry(id: 'botanical' | 'fan', generations = 4): RadialGeometry {
  const count = clampGenerations(generations) - 1
  const root = id === 'botanical' ? 235 : 250
  const outer = id === 'botanical' ? 1210 : 1460
  const weights = Array.from({ length: count }, (_, i) => 1 + i * 0.22)
  const sum = weights.reduce((a, b) => a + b, 0)
  const radii = [root]
  weights.forEach(weight => radii.push(radii[radii.length - 1] + (outer - root) * weight / sum))
  return { cx: id === 'botanical' ? 1600 : 1800, cy: id === 'botanical' ? 1648 : 1890, radii, sweep: id === 'botanical' ? Math.PI * 2 : Math.PI }
}

const point = (cx: number, cy: number, radius: number, angle: number): string =>
  `${(cx + radius * Math.cos(angle)).toFixed(3)} ${(cy + radius * Math.sin(angle)).toFixed(3)}`

/** Reverse lower semicircle paths to keep those labels upright. */
export function labelArc(cx: number, cy: number, radius: number, start: number, end: number, reverse = false): string {
  return `M ${point(cx, cy, radius, reverse ? end : start)} A ${radius} ${radius} 0 ${end - start > Math.PI ? 1 : 0} ${reverse ? 0 : 1} ${point(cx, cy, radius, reverse ? start : end)}`
}

/** SVG text stays selectable/sharp in PDFs; user content is always escaped. */
export function renderTemplateSvg(options: TemplateRenderOptions, measure: MeasureText): { svg: string; smallText: boolean } {
  const { template, background } = options
  const [width, height] = templateSize(template)
  const font = options.fontFamily ? `'${options.fontFamily}'` : FONT
  const fontScale = Math.min(1.35, Math.max(0.75, options.fontScale ?? 1))
  const ink = template === 'botanical' ? '#263c25' : '#382c27'
  const line = template === 'botanical' ? '#728565' : '#9a7b70'
  const accent = template === 'botanical' ? '#45633b' : '#7b3541'
  let smallText = false
  let definitions = ''
  let geometry = ''
  let labels = ''
  const straightLabel = (box: LabelBox): string => {
    const person = options.slots[box.number - 1]?.person
    if (!person && !options.showUnknown) return ''
    const name = person ? fullName(person) || options.unknown : options.unknown
    const dates = person && options.showDates ? datesOf(person) : ''
    const dateSize = Math.min(template === 'oak' ? 18 : 34, box.fontSize * 0.7)
    const fitted = fitLabel(name, box.width, box.height - (dates ? dateSize * 1.5 : 0), box.fontSize * fontScale, measure)
    if (person && fitted.size < (template === 'oak' ? 13 : 26)) smallText = true
    const lineHeight = fitted.size * 1.15
    const total = fitted.lines.length * lineHeight + (dates ? dateSize * 1.5 : 0)
    const first = -total / 2 + fitted.size * 0.85
    return `<g data-slot="${box.number}" transform="translate(${box.x} ${box.y}) rotate(${box.rotation})" fill="${ink}">
      <title>${escapeXml(name)}</title>
      <text text-anchor="middle" font-size="${fitted.size}" font-weight="600">${fitted.lines.map((line, i) => `<tspan x="0" y="${first + i * lineHeight}">${escapeXml(line)}</tspan>`).join('')}</text>
      ${dates ? `<text text-anchor="middle" font-size="${dateSize}" y="${first + fitted.lines.length * lineHeight + dateSize * 0.25}">${escapeXml(dates)}</text>` : ''}
    </g>`
  }
  if (template === 'oak') {
    labels = templateBoxes('oak').map(straightLabel).join('')
  } else {
    const generations = clampGenerations(options.generations)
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
        geometry += `<path data-sector="${number}" d="${shape}" fill="${template === 'botanical' ? '#a9bd92' : '#cbb49d'}" fill-opacity="${i % 2 ? 0.055 : 0.13}" stroke="${line}" stroke-width="1.3"/>`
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
        const lineHeight = fitted.size * 1.2
        const total = fitted.lines.length * lineHeight + (dates ? dateSize * 1.45 : 0)
        const reverse = template === 'botanical' && Math.sin(midAngle) > 0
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
          return `<text font-size="${fittedSize}" font-weight="${bold ? 600 : 400}" text-anchor="middle"><textPath href="#${id}" startOffset="50%">${escapeXml(text)}</textPath></text>`
        }
        const dateRadius = middle + direction * (-total / 2 + fitted.lines.length * lineHeight + dateSize * 0.95)
        labels += `<g data-slot="${number}" fill="${ink}"><title>${escapeXml(name)}</title>${fitted.lines.map((text, index) => curvedLine(text, first + direction * index * lineHeight, fitted.size, String(index), true)).join('')}${dates ? curvedLine(dates, dateRadius, dateSize, 'date', false) : ''}</g>`
      }
    }
    const outer = radii[radii.length - 1]
    geometry += template === 'botanical'
      ? `<circle cx="${cx}" cy="${cy}" r="${outer}" fill="none" stroke="${accent}" stroke-width="3"/>`
      : `<path d="${labelArc(cx, cy, outer, -Math.PI, 0)}" fill="none" stroke="${accent}" stroke-width="4"/>`
    geometry += `<circle cx="${cx}" cy="${cy}" r="${radii[0]}" fill="${template === 'botanical' ? '#fbfbf4' : '#faf1df'}" stroke="${accent}" stroke-width="3"/><circle cx="${cx}" cy="${cy}" r="${radii[0] - 12}" fill="none" stroke="${line}" stroke-width="1"/>`
    labels += straightLabel({ number: 1, x: cx, y: cy, width: radii[0] * 1.55, height: radii[0] * 1.2, fontSize: 64, rotation: 0 })
  }
  const titleY = template === 'botanical' ? 178 : template === 'oak' ? 67 : 235
  const titleWidth = template === 'botanical' ? 2450 : template === 'oak' ? 860 : 2440
  const title = fitLabel(options.title, titleWidth, template === 'oak' ? 58 : 140, template === 'oak' ? 38 : 82, measure)
  const titleTop = titleY - (title.lines.length - 1) * title.size * 0.6
  const heading = `<text text-anchor="middle" font-size="${title.size}" font-weight="600" fill="${ink}">${title.lines.map((line, i) => `<tspan x="${width / 2}" y="${titleTop + i * title.size * 1.15}">${escapeXml(line)}</tspan>`).join('')}</text>`
  const footer = template === 'fan' || template === 'botanical'
    ? `<text x="${width / 2}" y="${template === 'fan' ? 2270 : 3090}" text-anchor="middle" font-size="34" fill="${ink}">${escapeXml(options.subtitle)}</text>` : ''
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(options.title)}" style="font-family:${escapeXml(font)};display:block;width:100%;height:100%"><defs><style>${options.fontCss ?? ''}</style>${definitions}</defs><image href="${escapeXml(background)}" width="${width}" height="${height}"/>${geometry}${heading}${labels}${footer}</svg>`,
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
