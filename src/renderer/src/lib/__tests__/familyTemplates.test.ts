import { describe, expect, it } from 'vitest'
import type { Family, Person } from '@shared/types'
import { TEMPLATE_IDS, templateAncestors, templateBoxes, renderTemplateSvg, fitLabel, templatePageSvg, templateHtml, type MeasureText } from '../familyTemplates'

const person = (id: string): Person => ({ id, givenName: id, surname: 'Test' } as Person)
const family = (id: string, child: string, father: string | null, mother: string | null): Family => ({ id, childIds: [child], husbandId: father, wifeId: mother } as Family)
const measure: MeasureText = (text, size) => Array.from(text).length * size * 0.6

describe('print template ancestry', () => {
  it('builds a full seven-generation pedigree in stable Ahnentafel order', () => {
    const people = Array.from({ length: 127 }, (_, i) => person(`p${i + 1}`))
    const families = Array.from({ length: 63 }, (_, i) => family(`f${i + 1}`, `p${i + 1}`, `p${(i + 1) * 2}`, `p${(i + 1) * 2 + 1}`))
    const result = templateAncestors('p1', people, families, 7)
    expect(result.slots).toHaveLength(127)
    expect(result.slots.map(slot => [slot.number, slot.person?.id])).toEqual(people.map((p, i) => [i + 1, p.id]))
    expect(result.ambiguous).toBe(false)
    expect(result.cycle).toBe(false)
  })
  it.each([[-10, 15], [7.9, 127], [99, 255], [Number.NaN, 15], [Number.POSITIVE_INFINITY, 15]])('bounds an invalid generation count %s', (generations, size) => {
    expect(templateAncestors('root', [person('root')], [], generations).slots).toHaveLength(size)
  })
  it('keeps missing parents and their ancestors in the correct fixed slots', () => {
    const result = templateAncestors('root', ['root', 'mother', 'grandfather'].map(person), [family('a', 'root', null, 'mother'), family('b', 'mother', 'grandfather', null)])
    expect(result.slots).toHaveLength(15)
    expect(result.slots.filter(s => s.person).map(s => [s.number, s.person!.id])).toEqual([[1, 'root'], [3, 'mother'], [6, 'grandfather']])
  })
  it('prefers birth parents and flags competing families', () => {
    const adopted = { ...family('a', 'root', 'adoptive', null), childRelations: { root: { father: 'adopted' as const, mother: null } } }
    const result = templateAncestors('root', ['root', 'birth', 'adoptive'].map(person), [adopted, family('z', 'root', 'birth', null)])
    expect(result.slots[1].person!.id).toBe('birth')
    expect(result.ambiguous).toBe(true)
  })
  it('allows pedigree collapse but stops circular parent relationships', () => {
    const people = ['root', 'father', 'mother', 'shared'].map(person)
    const families = [family('a', 'root', 'father', 'mother'), family('b', 'father', 'shared', null), family('c', 'mother', 'shared', 'root')]
    const result = templateAncestors('root', people, families)
    expect(result.slots[3].person!.id).toBe('shared')
    expect(result.slots[5].person!.id).toBe('shared')
    expect(result.slots[6].person).toBeUndefined()
    expect(result.cycle).toBe(true)
  })
})

describe('template artwork overlay', () => {
  it('keeps the fixed oak artwork mapped to its fifteen label panels', () => {
    const boxes = templateBoxes('oak')
    expect(boxes.map(b => b.number)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1))
    expect(new Set(boxes.map(b => `${b.x},${b.y}`)).size).toBe(15)
    expect(boxes.every(b => b.rotation >= -90 && b.rotation <= 90)).toBe(true)
  })
  it.each(['botanical', 'fan'] as const)('%s curves all 126 ancestor labels at seven generations', template => {
    const slots = Array.from({ length: 127 }, (_, i) => ({ number: i + 1, person: person(`Ős-${String(i + 1).padStart(3, '0')}`) }))
    const rendered = renderTemplateSvg({ template, background: 'data:image/png;base64,abc', slots, generations: 7, title: 'Őseink', subtitle: '7 generáció', showDates: false, showUnknown: false, unknown: '?', fontFamily: 'Test Family', fontCss: '@font-face{font-family:"Test Family";src:url(data:font/woff2;base64,abc)}' }, measure)
    const document = new DOMParser().parseFromString(rendered.svg, 'image/svg+xml')
    expect(document.querySelector('parsererror')).toBeNull()
    expect(document.querySelectorAll('[data-slot]')).toHaveLength(127)
    const paths = Array.from(document.querySelectorAll('path[id]'))
    expect(new Set(paths.map(path => path.id)).size).toBe(paths.length)
    for (let i = 2; i <= 127; i++) {
      const label = document.querySelector(`[data-slot="${i}"]`)!
      expect(label.querySelector('title')?.textContent).toContain(`Ős-${String(i).padStart(3, '0')}`)
      const curved = Array.from(label.querySelectorAll('textPath'))
      expect(curved.length).toBeGreaterThan(0)
      for (const textPath of curved) {
        const href = textPath.getAttribute('href') || textPath.getAttribute('xlink:href')
        expect(href).toMatch(/^#/)
        const arc = document.getElementById(href!.slice(1))!
        expect(arc).not.toBeNull()
        expect(arc.getAttribute('d')).toMatch(/[Aa]/)
      }
    }
    expect(rendered.svg).toContain('data:font/woff2;base64,abc')
    expect(rendered.svg).toContain('Test Family')
  })
  it('fits a long unbroken surname without losing characters', () => {
    const name = 'ÁrvíztűrőTükörfúrógép'.repeat(4)
    const result = fitLabel(name, 146, 44, 22, measure)
    expect(result.lines.join('')).toBe(name)
    expect(result.lines).toEqual([name])
    expect(result.lines.every(line => measure(line, result.size, true) <= 146)).toBe(true)
    expect(result.lines.length * result.size * 1.15).toBeLessThanOrEqual(44)
  })
  it.each(TEMPLATE_IDS.flatMap(template => [4, 5, 6, 7, 8].map(generations => ({ template, generations }))))('$template at $generations generations never breaks a name inside a word', ({ template, generations }) => {
    const names = ['Bírók Tamás', 'Aschenschwandtner Henrik', 'Schönberg-Lichtenstein Friedrich-Wilhelm', 'Щербакова-Ёлкина Александра', 'V. Szabó Mihály']
    const slots = Array.from({ length: 2 ** generations - 1 }, (_, index) => ({ number: index + 1, person: { ...person(String(index)), surname: '', givenName: names[index % names.length] } }))
    const { svg } = renderTemplateSvg({ template, generations, slots, background: '', title: '', subtitle: '', showDates: false, showUnknown: false, unknown: '?' }, measure)
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
    for (const group of doc.querySelectorAll('[data-slot]')) {
      const expected = group.querySelector('title')!.textContent!.split(/\s+/)
      const lines = [...group.querySelectorAll('textPath, tspan')].map(line => line.textContent!)
      expect(lines.flatMap(line => line.split(/\s+/))).toEqual(expected)
    }
  })
  it('escapes user data and makes a self-contained printable page', () => {
    const root = { ...person('root'), givenName: '<script>alert(1)</script>', surname: 'A & B' }
    const result = renderTemplateSvg({ template: 'oak', background: 'data:image/png;base64,abc', slots: [{ number: 1, person: root }], title: 'Family <2026> & friends', subtitle: '', showDates: false, showUnknown: false, unknown: '?' }, measure)
    expect(result.svg).not.toContain('<script>')
    expect(result.svg).toContain('&lt;script&gt;')
    expect(result.svg).toContain('A &amp; B')
    expect(result.svg.match(/data-slot=/g)).toHaveLength(1)
    const html = templateHtml(templatePageSvg(result.svg, 'oak', 'A3'), 'oak', 'A3', 'Print')
    expect(html).toContain('size: 420mm 297mm')
    expect(html).toContain('data:image/png;base64,abc')
    expect(html).toContain('font-src data:')
    expect(html).not.toContain('file://')
  })
})
