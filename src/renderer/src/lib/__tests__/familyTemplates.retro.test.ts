import { describe, expect, it } from 'vitest'
import type { Person } from '@shared/types'
import { APP_LANGUAGES } from '@shared/languages'
import { DEFAULT_GENERATIONS, TEMPLATE_IDS, paperSize, renderTemplateSvg, templateSize, type TemplateId, type MeasureText } from '../familyTemplates'

const designs = ['archive', 'deco', 'atlas', 'cyanotype', 'chronicle'] as const
const rectangular = new Set<TemplateId>(['archive', 'atlas', 'chronicle'])
const measure: MeasureText = (text, size) => Array.from(text).length * size * 0.6
const slots = Array.from({ length: 255 }, (_, i) => ({
  number: i + 1,
  person: { id: String(i + 1), givenName: `Ős-${i + 1}`, surname: i === 127 ? 'Щербакова-Ёлкина' : 'Árvíztűrő', birthDate: '1850', deathDate: '1928' } as Person
}))
const render = (template: TemplateId, generations: number, overrides = {}) => renderTemplateSvg({
  template, generations, slots, background: 'data:image/png;base64,abc', title: 'Őseink családfája', subtitle: `${generations} generáció`,
  footerTitle: 'Családi örökség', showDates: true, showUnknown: false, unknown: '?', ...overrides
}, measure)
const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml')
const compact = (value: string | null | undefined) => (value ?? '').replace(/\s/g, '')
type Point = [number, number]
type Cell = { x: number; y: number; width: number; height: number }

// Read actual SVG endpoints, independently of the renderer's routing formula.
function endpoints(path: Element): [Point, Point] {
  const tokens = (path.getAttribute('d') ?? '').match(/[MLHVmlhv]|[-+]?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/gi) ?? []
  let command = '', x = 0, y = 0
  let first: Point | undefined
  for (let i = 0; i < tokens.length;) {
    if (/^[MLHV]$/i.test(tokens[i])) command = tokens[i++]
    const relative = command === command.toLowerCase()
    if (/^[ML]$/i.test(command)) {
      const a = Number(tokens[i++]), b = Number(tokens[i++])
      x = relative ? x + a : a; y = relative ? y + b : b
    } else if (/^H$/i.test(command)) {
      const a = Number(tokens[i++]); x = relative ? x + a : a
    } else if (/^V$/i.test(command)) {
      const b = Number(tokens[i++]); y = relative ? y + b : b
    } else throw new Error(`Unsupported connector command: ${command}`)
    first ??= [x, y]
  }
  if (!first) throw new Error('Empty connector path')
  return [first, [x, y]]
}
function onBoundary([x, y]: Point, cell: Cell): boolean {
  const tolerance = 2
  const inside = x >= cell.x - tolerance && x <= cell.x + cell.width + tolerance && y >= cell.y - tolerance && y <= cell.y + cell.height + tolerance
  return inside && Math.min(Math.abs(x - cell.x), Math.abs(x - cell.x - cell.width), Math.abs(y - cell.y), Math.abs(y - cell.y - cell.height)) <= tolerance
}

describe('retro family template layouts', () => {
  it('registers all eight designs with sensible default depth and paper orientation', () => {
    expect(new Set(TEMPLATE_IDS).size).toBe(8)
    expect(TEMPLATE_IDS).toEqual(expect.arrayContaining([...designs]))
    expect(DEFAULT_GENERATIONS).toMatchObject({ oak: 4, botanical: 7, fan: 5, archive: 5, deco: 7, atlas: 5, cyanotype: 7, chronicle: 5 })
    for (const id of designs) {
      expect(paperSize(id, 'A1')).toEqual(id === 'cyanotype' ? [594, 841] : [841, 594])
      expect(paperSize(id, 'A4')).toEqual(id === 'cyanotype' ? [210, 297] : [297, 210])
    }
  })

  for (const template of designs) for (const generations of [4, 7, 8]) {
    it(`${template} retains all binary slots and name glyphs at ${generations} generations`, () => {
      const capacity = 2 ** generations - 1
      const rendered = render(template, generations)
      const doc = parse(rendered.svg)
      expect(doc.querySelector('parsererror')).toBeNull()
      expect(rendered.svg).not.toMatch(/\b(?:NaN|Infinity)\b/)
      const labels = [...doc.querySelectorAll('[data-slot]')]
      expect(labels).toHaveLength(capacity)
      expect(new Set(labels.map(label => label.getAttribute('data-slot'))).size).toBe(capacity)
      for (const label of labels) {
        const n = Number(label.getAttribute('data-slot'))
        const title = compact(label.querySelector('title')?.textContent)
        const visible = compact([...label.querySelectorAll('text')].map(text => text.textContent).join(''))
        expect(title).toContain(`Ős-${n}`)
        expect(visible).toContain(title)
      }
      if (!rectangular.has(template)) {
        expect(doc.querySelectorAll('[data-sector]')).toHaveLength(capacity - 1)
        for (const label of labels.filter(label => label.getAttribute('data-slot') !== '1')) {
          expect(label.querySelector('textPath')).not.toBeNull()
        }
      }
    })
  }

  for (const template of ['archive', 'atlas', 'chronicle'] as const) for (const generations of [4, 7, 8]) {
    it(`${template} connects each cell to its two parents within the artwork at depth ${generations}`, () => {
      const doc = parse(render(template, generations).svg)
      const capacity = 2 ** generations - 1
      const [width, height] = templateSize(template)
      const cells = new Map<number, Cell>()
      for (const element of doc.querySelectorAll('[data-cell]')) {
        const cell = Object.fromEntries(['x', 'y', 'width', 'height'].map(key => [key, Number(element.getAttribute(key))])) as Cell
        expect(Object.values(cell).every(Number.isFinite)).toBe(true)
        expect(cell.width).toBeGreaterThan(0)
        expect(cell.height).toBeGreaterThan(0)
        expect(cell.x).toBeGreaterThanOrEqual(0)
        expect(cell.y).toBeGreaterThanOrEqual(0)
        expect(cell.x + cell.width).toBeLessThanOrEqual(width)
        expect(cell.y + cell.height).toBeLessThanOrEqual(height)
        cells.set(Number(element.getAttribute('data-cell')), cell)
      }
      expect(cells.size).toBe(capacity)
      const connections = [...doc.querySelectorAll('[data-child][data-parent]')]
      expect(connections).toHaveLength(capacity - 1)
      const parents = new Set<number>()
      for (const connection of connections) {
        const child = Number(connection.getAttribute('data-child'))
        const parent = Number(connection.getAttribute('data-parent'))
        expect(Math.floor(parent / 2)).toBe(child)
        expect(parents.has(parent)).toBe(false)
        parents.add(parent)
        const [start, end] = endpoints(connection)
        expect(onBoundary(start, cells.get(child)!), `${child}→${parent} starts on child`).toBe(true)
        expect(onBoundary(end, cells.get(parent)!), `${child}→${parent} ends on parent`).toBe(true)
      }
      expect([...parents].sort((a, b) => a - b)).toEqual(Array.from({ length: capacity - 1 }, (_, i) => i + 2))
      if (generations >= 7 && template !== 'atlas') {
        expect(doc.querySelector(`[data-slot="${2 ** (generations - 1)}"]`)?.getAttribute('transform')).toMatch(/rotate\(-?90\)/)
      }
      if (template === 'atlas' && generations === 8) expect(render(template, generations).smallText).toBe(true)
    })
  }

  it.each(designs)('%s keeps unknown ancestors in their numbered slots without inventing relatives', template => {
    const doc = parse(render(template, 4, { slots: [slots[0]], showUnknown: true }).svg)
    expect(doc.querySelectorAll('[data-slot]')).toHaveLength(15)
    expect(doc.querySelector('[data-slot="15"]')?.textContent).toContain('?')
    expect(doc.querySelector('[data-slot="15"]')?.textContent).not.toContain('Ős-15')
  })

  it.each(designs)('%s preserves long translated headings and footers', template => {
    for (const title of ['Árvíztűrő tükörfúrógép — a családunk története', 'Die Familiengeschichte unserer Vorfahren und Nachkommen', 'Семейная летопись: предки Щербаковой-Ёлкиной']) {
      const footerTitle = `${title} & <2026>`
      const doc = parse(render(template, 7, { title, footerTitle }).svg)
      expect(doc.querySelector('parsererror')).toBeNull()
      const visible = compact([...doc.querySelectorAll('text')].map(text => text.textContent).join(''))
      expect(visible).toContain(compact(title))
      expect(visible).toContain(compact(footerTitle))
    }
  })
})

describe('family template translations', () => {
  const localeFiles = import.meta.glob('../../i18n/locales/*.json', { eager: true, import: 'default' }) as Record<string, { templates?: Record<string, string> }>
  const english = localeFiles['../../i18n/locales/en.json'].templates!
  const variables = (text: string) => [...text.matchAll(/{{\s*([^}]+?)\s*}}/g)].map(match => match[1]).sort()
  it.each(APP_LANGUAGES)('%s provides every template label and interpolation variable', language => {
    const translated = localeFiles[`../../i18n/locales/${language}.json`].templates
    expect(translated).toBeDefined()
    expect(Object.keys(translated!).sort()).toEqual(Object.keys(english).sort())
    for (const [key, value] of Object.entries(english)) {
      expect(typeof translated![key], key).toBe('string')
      expect(translated![key].trim().length, key).toBeGreaterThan(0)
      expect(variables(translated![key]), key).toEqual(variables(value))
    }
    for (const template of designs) expect(translated![template], template).toBeTruthy()
  })
})
