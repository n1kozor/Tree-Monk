import { describe, expect, it } from 'vitest'
import { layoutWholeTree } from '../wholeTree'
import { wholeTreeSvg } from '../wholeTreeSvg'
import { plotterSize, plotterSizeProblem } from '@shared/treeExportSize'
import type { Family, Person } from '@shared/types'
const person = (id: string): Person => ({ id, surname: 'Family', givenName: id, birthDate: '1900', deceased: true } as Person)
const family = (id: string, a: string | null, b: string | null, children: string[]): Family => ({ id, husbandId: a, wifeId: b, childIds: children } as Family)
const people = ['root', 'first-wife', 'second-wife', 'first-child', 'second-child', 'wife-father', 'wife-mother', 'isolated'].map(person)
const families = [family('first', 'root', 'first-wife', ['first-child']), family('second', 'root', 'second-wife', ['second-child']), family('wife-parents', 'wife-father', 'wife-mother', ['second-wife'])]
const options = { title: 'Family <tree>', dates: true, places: true, hideLiving: false, family: 'Test', fontCss: '', t: (key: string) => key, measure: (text: string, size: number) => text.length * size * 0.6 }
describe('complete family graph', () => {
  it.each(['TB', 'LR', 'compact'] as const)('includes every spouse, in-law, child and isolated person once (%s)', direction => {
    const layout = layoutWholeTree(people, families, direction)
    expect(layout.nodes.filter(n => n.kind === 'person').map(n => n.refId).sort()).toEqual(people.map(p => p.id).sort())
    expect(layout.nodes.filter(n => n.kind === 'family')).toHaveLength(3)
    expect(layout.edges.filter(e => e.source === 'person:root')).toHaveLength(2)
    expect(layout.edges.some(e => e.source === 'family:wife-parents' && e.target === 'person:second-wife')).toBe(true)
    expect(layout.groups.map(g => g.count).sort((a,b) => b-a)).toEqual([7, 1])
    for (const [i, a] of layout.nodes.entries()) {
      expect([a.x, a.y, a.width, a.height].every(Number.isFinite)).toBe(true)
      expect(a.x + a.width).toBeLessThanOrEqual(layout.width)
      expect(a.y + a.height).toBeLessThanOrEqual(layout.height)
      for (const b of layout.nodes.slice(i + 1)) expect(a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y).toBe(false)
    }
    expect(layout.cyclic).toBe(false)
    for (const edge of layout.edges) for (let i = 1; i < edge.points.length; i++) {
      const a = edge.points[i - 1], b = edge.points[i]
      expect(a.x === b.x || a.y === b.y).toBe(true)
      for (const node of layout.nodes) {
        // No segment may pass through the interior of a person's/family's card.
        const intersects = a.x === b.x
          ? a.x > node.x && a.x < node.x + node.width && Math.max(a.y, b.y) > node.y && Math.min(a.y, b.y) < node.y + node.height
          : a.y > node.y && a.y < node.y + node.height && Math.max(a.x, b.x) > node.x && Math.min(a.x, b.x) < node.x + node.width
        expect(intersects).toBe(false)
      }
    }
  })
  it('retains cycles and flags missing references instead of inventing or dropping people', () => {
    const graph = layoutWholeTree([person('a'), person('b')], [family('a', 'a', 'missing', ['b']), family('b', 'b', null, ['a'])])
    expect(graph.cyclic).toBe(true)
    expect(graph.missing).toBe(1)
    expect(graph.nodes.filter(n => n.kind === 'person')).toHaveLength(2)
    expect(graph.edges).toHaveLength(4)
    expect(graph.edges.flatMap(e => e.points).every(p => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true)
  })
  it('is deterministic across incoming database order', () => {
    expect(layoutWholeTree(people, families)).toEqual(layoutWholeTree([...people].reverse(), [...families].reverse()))
  })
  it('lays out 3000 people without a generation or person cutoff', () => {
    const many = Array.from({ length: 3000 }, (_, i) => person(String(i)))
    const unions = Array.from({ length: 999 }, (_, i) => family(String(i), String(i * 3), String(i * 3 + 1), [String(i * 3 + 2)]))
    const graph = layoutWholeTree(many, unions)
    expect(graph.nodes.filter(n => n.kind === 'person')).toHaveLength(3000)
    expect(graph.edges).toHaveLength(2997)
    expect(graph.groups.reduce((sum, g) => sum + g.count, 0)).toBe(3000)
  }, 20000)
  it('exports complete vector identities and non-birth connections, without leaking hidden names', () => {
    const living = { ...person('SECRET-NAME'), deceased: false, birthPlace: 'SECRET-PLACE' }
    const kin = { ...family('adoptive', 'SECRET-NAME', null, ['child']), marriageDate: 'SECRET-DATE', childRelations: { child: { father: 'adopted' as const, mother: null } } }
    const persons = [living, person('child')]
    const graph = layoutWholeTree(persons, [kin])
    const art = wholeTreeSvg(graph, persons, [kin], { ...options, hideLiving: true })
    const doc = new DOMParser().parseFromString(art.svg, 'image/svg+xml')
    expect(doc.querySelector('parsererror')).toBeNull()
    expect(doc.querySelectorAll('[data-person]')).toHaveLength(2)
    expect(doc.querySelectorAll('[data-union]')).toHaveLength(1)
    expect(doc.querySelectorAll('[stroke-dasharray]')).toHaveLength(1)
    expect(doc.documentElement.textContent).not.toContain('SECRET-')
    expect(art.svg).toContain('Family &lt;tree&gt;')
  })
  it('keeps the embedded font licence literal, so the saved .svg is valid XML', () => {
    // The OFL text has '&' (and some licences '<url>'): unescaped they broke the
    // standalone file with "xmlParseEntityRef: no name".
    const fontCss = "/*\nCopyright 2017 The EB Garamond Project Authors & contributors <https://example.org> ]]> x\n*/\n@font-face{font-family:'Test'}"
    const graph = layoutWholeTree(people, families)
    const art = wholeTreeSvg(graph, people, families, { ...options, fontCss })
    const doc = new DOMParser().parseFromString(art.svg, 'image/svg+xml')
    expect(doc.querySelector('parsererror')).toBeNull()
    expect(doc.querySelector('style')?.textContent).toBe(fontCss)
  })
  it('handles a connected tree of 2047 people across eleven generations', () => {
    const many = Array.from({ length: 2047 }, (_, i) => person(String(i)))
    const unions = Array.from({ length: 1023 }, (_, i) => family(String(i), String(i * 2 + 1), String(i * 2 + 2), [String(i)]))
    const graph = layoutWholeTree(many, unions)
    expect(graph.groups).toHaveLength(1)
    expect(graph.groups[0].count).toBe(2047)
    expect(graph.nodes.filter(n => n.kind === 'person')).toHaveLength(2047)
    expect(graph.edges).toHaveLength(3069)
    expect(graph.cyclic).toBe(false)
    const compact = layoutWholeTree(many, unions, 'compact')
    expect(compact.groups).toHaveLength(1)
    expect(compact.nodes).toHaveLength(graph.nodes.length)
    expect(compact.edges).toHaveLength(graph.edges.length)
    expect(Math.max(compact.width / compact.height, compact.height / compact.width)).toBeLessThan(4)
  }, 30000)
})
describe('plotter physical sizes', () => {
  it('keeps the aspect ratio for standard roll widths', () => { expect(plotterSize(1000, 2000, 914, 'pdf')).toEqual({ width: 914, height: 1828 }) })
  it('never silently shrinks an oversized PDF, while SVG can remain full size', () => {
    expect(() => plotterSize(1000, 6000, 914, 'pdf')).toThrow()
    expect(plotterSize(1000, 6000, 914, 'svg').height).toBe(5484)
  })
  it.each([NaN, Infinity, 0, -100, 100001])('rejects invalid physical widths %s', width => { expect(() => plotterSize(1000, 2000, width, 'pdf')).toThrow() })
  it('lets an SVG export the natural size of a huge tree (no upper limit)', () => {
    // A ~118 m wide tree at its natural size was refused with the PDF message.
    expect(plotterSizeProblem(447325, 3776, 118355, 'svg')).toBeNull()
    expect(plotterSize(447325, 3776, 118355, 'svg').width).toBe(118355)
    expect(plotterSizeProblem(447325, 3776, 118355, 'pdf')).toBe('pdfTooLarge')
  })
  it('names the reason a size is refused', () => {
    expect(plotterSizeProblem(1000, 2000, 99, 'svg')).toBe('tooNarrow')
    expect(plotterSizeProblem(1000, 2000, NaN, 'svg')).toBe('invalid')
    expect(plotterSizeProblem(1000, 2000, 914, 'pdf')).toBeNull()
  })
})
