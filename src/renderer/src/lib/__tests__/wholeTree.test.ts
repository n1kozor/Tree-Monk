import { describe, expect, it } from 'vitest'
import { layoutWholeTree, type WholeLayout } from '../wholeTree'
import { wholeTreeSvg } from '../wholeTreeSvg'
import { plotterSize, plotterSizeProblem } from '@shared/treeExportSize'
import type { Family, Person } from '@shared/types'
const person = (id: string): Person => ({ id, surname: 'Family', givenName: id, birthDate: '1900', deceased: true } as Person)
const family = (id: string, a: string | null, b: string | null, children: string[]): Family => ({ id, husbandId: a, wifeId: b, childIds: children } as Family)
const people = ['root', 'first-wife', 'second-wife', 'first-child', 'second-child', 'wife-father', 'wife-mother', 'isolated'].map(person)
const families = [family('first', 'root', 'first-wife', ['first-child']), family('second', 'root', 'second-wife', ['second-child']), family('wife-parents', 'wife-father', 'wife-mother', ['second-wife'])]
const options = { title: 'Family <tree>', dates: true, places: true, hideLiving: false, family: 'Test', fontCss: '', t: (key: string) => key, formatDate: (date: string) => `on ${date}`, measure: (text: string, size: number) => text.length * size * 0.6 }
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

/** What is wrong with a drawing: lines of two families on top of each other, lines through
 *  cards, slanting lines, and cards on top of each other. */
function faults({ nodes, edges }: WholeLayout): string[] {
  const found = new Set<string>()
  const segments = edges.flatMap(({ familyId, points }) =>
    points.slice(1).map((b, i) => {
      const a = points[i]
      return { familyId, left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y) }
    })
  )
  for (const [i, s] of segments.entries()) {
    const isLevel = s.top === s.bottom
    if (!isLevel && s.left !== s.right) found.add(`${s.familyId} slants`)
    for (const o of segments.slice(i + 1)) {
      if (o.familyId === s.familyId || (o.top === o.bottom) !== isLevel) continue
      const apart = isLevel ? Math.abs(o.top - s.top) : Math.abs(o.left - s.left)
      const shared = isLevel ? Math.min(o.right, s.right) - Math.max(o.left, s.left) : Math.min(o.bottom, s.bottom) - Math.max(o.top, s.top)
      if (apart < 5 && shared > 1) found.add(`${s.familyId} on ${o.familyId}`)
    }
    for (const n of nodes)
      if (s.right > n.x && s.left < n.x + n.width && s.bottom > n.y && s.top < n.y + n.height) found.add(`${s.familyId} through ${n.id}`)
  }
  for (const [i, a] of nodes.entries())
    for (const b of nodes.slice(i + 1))
      if (a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y) found.add(`${a.id} on ${b.id}`)
  return [...found]
}

/** Five generations whose cousins marry, whose widowers marry again, and with in-laws' parents. */
function village(): { people: Person[]; families: Family[] } {
  const people: Person[] = []
  const families: Family[] = []
  const add = (year: number): string => {
    people.push({ ...person(`p${people.length}`), birthDate: String(year) })
    return people[people.length - 1].id
  }
  const marry = (a: string | null, b: string | null, children: string[], year?: number): void => {
    families.push({ ...family(`f${families.length}`, a, b, children), marriageDate: year ? String(year) : null })
  }
  let couples = [0, 1, 2, 3].map((i) => [add(1700 + i), add(1703 + i)])
  for (let year = 1725; year < 1850; year += 27) {
    const houses = couples.map(([a, b], i) => {
      const children = Array.from({ length: 2 + (i % 3) }, (_, k) => add(year + 2 * k))
      marry(a, b, children, i % 2 ? year - 1 : undefined)
      return children
    })
    couples = houses.flatMap((children, i) => {
      const cousin = houses[(i + 1) % houses.length][1]
      const stranger = add(year + 1)
      marry(add(year - 25), add(year - 22), [stranger, add(year + 4)])
      return i % 2 ? [[children[0], stranger], [children[0], add(year + 9)]] : [[children[0], cousin]]
    }).slice(0, 5)
  }
  for (const [a, b] of couples) marry(a, b, [])
  return { people, families }
}

describe('lines of the complete tree', () => {
  const at = (layout: WholeLayout, id: string): WholeLayout['nodes'][number] => layout.nodes.find((n) => n.refId === id)!

  it.each(['TB', 'LR', 'compact'] as const)('gives every family lines of its own (%s)', (direction) => {
    // They all ran along the middle between two generations, and looked like one line.
    const { people, families } = village()
    const layout = layoutWholeTree(people, families, direction)
    expect(families.length).toBeGreaterThan(25)
    expect(layout.nodes).toHaveLength(people.length + families.length)
    expect(faults(layout)).toEqual([])
  })
  it('puts couples side by side, and the children below them from the eldest to the youngest', () => {
    const born = (id: string, birthDate: string): Person => ({ ...person(id), birthDate })
    const couple = family('f', 'man', 'woman', ['young', 'old', 'middle'])
    const layout = layoutWholeTree(
      [person('woman'), person('man'), born('young', '1930'), born('old', '1921'), born('middle', '1925')],
      [couple]
    )
    const [man, woman, sign] = ['man', 'woman', 'f'].map((id) => at(layout, id))
    expect(man.y).toBe(woman.y)
    expect(woman.x - (man.x + man.width)).toBeGreaterThan(0)
    expect(woman.x - (man.x + man.width)).toBeLessThan(60)
    const middle = (man.x + woman.x + woman.width) / 2
    expect(sign.x + sign.width / 2).toBe(middle)
    const children = ['old', 'middle', 'young'].map((id) => at(layout, id))
    expect(children.map((c) => c.x)).toEqual(children.map((c) => c.x).sort((a, b) => a - b))
    expect(children[1].x + children[1].width / 2).toBe(middle)
    for (const child of children) expect(child.y).toBeGreaterThan(sign.y + sign.height)
  })
  it('puts somebody who married twice between both spouses, the first on the left', () => {
    const layout = layoutWholeTree(
      ['a-second', 'b-first', 'c-man'].map(person),
      [{ ...family('x', 'c-man', 'a-second', []), marriageDate: '1930' }, { ...family('y', 'c-man', 'b-first', []), marriageDate: '1920' }]
    )
    const order = layout.nodes.filter((n) => n.kind === 'person').sort((a, b) => a.x - b.x)
    expect(order.map((n) => n.refId)).toEqual(['b-first', 'c-man', 'a-second'])
  })
  it('puts the parents of both partners in one row, right above them', () => {
    const { nodes } = layoutWholeTree(
      ['he', 'she', 'his-father', 'his-mother', 'her-father', 'her-mother'].map(person),
      [family('b', 'he', 'she', []), family('c', 'his-father', 'his-mother', ['he']), family('d', 'her-father', 'her-mother', ['she'])]
    )
    const row = nodes.filter((n) => n.kind === 'person' && n.y < nodes.find((o) => o.refId === 'he')!.y).sort((a, b) => a.x - b.x)
    expect(row.map((n) => n.refId)).toEqual(['his-father', 'his-mother', 'her-father', 'her-mother'])
    expect(new Set(row.map((n) => n.y)).size).toBe(1)
  })
  it.each(['TB', 'LR', 'compact'] as const)('draws the odd cases without a fault, too (%s)', (direction) => {
    const cases: Family[][] = [
      // Married twice to the same person.
      [family('a', 'p1', 'p2', ['p3']), family('b', 'p1', 'p2', ['p4'])],
      // Four marriages, two of them with nobody known.
      [family('a', 'p1', 'p2', ['p3']), family('b', 'p1', 'p4', ['p5']), family('c', 'p1', null, ['p6']), family('d', 'p1', null, ['p7', 'p8']), family('e', 'p1', 'p9', [])],
      // An uncle and his niece; brothers who married a mother and her daughter.
      [family('a', 'p1', 'p2', ['p3', 'p4']), family('b', 'p3', 'p5', ['p6']), family('c', 'p4', 'p6', ['p7'])],
      [family('a', 'p1', 'p2', ['p3', 'p4']), family('b', 'p3', 'p5', ['p6']), family('c', 'p4', 'p6', ['p7']), family('d', 'p8', 'p5', ['p9'])],
      // Somebody who married their own grandchild.
      [family('a', 'p1', 'p2', ['p3']), family('b', 'p3', 'p4', ['p5']), family('c', 'p1', 'p5', ['p6'])],
      // Birth parents and adoptive ones; brothers and sisters without parents.
      [family('a', 'p1', 'p2', ['p5']), family('b', 'p3', 'p4', ['p5', 'p6'])],
      [family('a', null, null, ['p1', 'p2', 'p3'])],
      // Their own ancestor, their own child, and married to themselves.
      [family('a', 'p1', 'p2', ['p3']), family('b', 'p3', null, ['p1'])],
      [family('a', 'p1', 'p2', ['p1', 'p3'])],
      [family('a', 'p1', 'p1', ['p2'])]
    ]
    for (const families of cases) {
      const ids = [...new Set(families.flatMap((f) => [f.husbandId, f.wifeId, ...f.childIds]))].filter((id): id is string => !!id)
      const layout = layoutWholeTree(ids.map(person), families, direction)
      expect(layout.nodes).toHaveLength(ids.length + families.length)
      expect(layout.edges).toHaveLength(
        families.reduce((sum, f) => sum + new Set([f.husbandId, f.wifeId].filter(Boolean)).size + f.childIds.length, 0)
      )
      expect(faults(layout)).toEqual([])
    }
  })
  it('keeps the smaller of two rows of generations close to the other', () => {
    // The wife's family is only known for one generation, the husband's for four.
    const layout = layoutWholeTree(
      ['g1', 'g2', 'g3', 'he', 'she', 'her-father', 'her-sister'].map(person),
      [family('a', 'g1', null, ['g2']), family('b', 'g2', null, ['g3']), family('c', 'g3', null, ['he']), family('d', 'he', 'she', []), family('e', 'her-father', null, ['she', 'her-sister'])]
    )
    expect(at(layout, 'her-father').y).toBe(at(layout, 'g3').y)
    expect(at(layout, 'her-sister').y).toBe(at(layout, 'she').y)
  })
  it.each(['TB', 'LR', 'compact'] as const)('leaves a gap in every line that another family crosses (%s)', (direction) => {
    const { people, families } = village()
    const layout = layoutWholeTree(people, families, direction)
    const turned = direction === 'LR'
    const flat = (p: { x: number; y: number }): [number, number] => (turned ? [p.y, p.x] : [p.x, p.y])
    const parts = layout.edges.flatMap(({ familyId, points }) =>
      points.slice(1).map((b, i) => ({ familyId, a: flat(points[i]), b: flat(b) }))
    )
    const lying = parts.filter(({ a, b }) => a[1] === b[1])
    const crossings = parts
      .filter(({ a, b }) => a[0] === b[0])
      .flatMap(({ familyId, a, b }) =>
        lying
          .filter(
            (l) =>
              l.familyId !== familyId &&
              Math.min(l.a[0], l.b[0]) < a[0] &&
              Math.max(l.a[0], l.b[0]) > a[0] &&
              Math.min(a[1], b[1]) < l.a[1] &&
              Math.max(a[1], b[1]) > l.a[1]
          )
          .map((l) => [a[0], l.a[1]])
      )
    expect(crossings.length).toBeGreaterThan(0)

    const { svg } = wholeTreeSvg(layout, people, families, options)
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
    const gaps = [...doc.querySelectorAll('g[pointer-events=none] > path[stroke-width="6"]')].flatMap((path) =>
      [...path.getAttribute('d')!.matchAll(/M (\S+) (\S+) L (\S+) (\S+)/g)].map(([, ...n]) => {
        const [x1, y1, x2, y2] = n.map(Number)
        return { from: flat({ x: x1, y: y1 }), to: flat({ x: x2, y: y2 }) }
      })
    )
    const open = crossings.filter(
      ([at, depth]) => !gaps.some(({ from, to }) => from[0] === at && from[1] < depth && to[1] > depth)
    )
    expect(open).toEqual([])
  })
  it('writes dates the way they are shown everywhere else, and no meaningless number', () => {
    const wed = { ...family('wed', 'root', 'first-wife', []), marriageDate: '24 Nov 1742' }
    const partners = { ...family('partners', 'wife-father', 'wife-mother', []), relationship: 'partner' as const }
    const labels = (dates: boolean): string[] => {
      const art = wholeTreeSvg(layoutWholeTree(people, [wed, partners]), people, [wed, partners], { ...options, dates })
      const doc = new DOMParser().parseFromString(art.svg, 'image/svg+xml')
      return ['wed', 'partners'].map((id) => doc.querySelector(`[data-union="${id}"] text`)?.textContent ?? '')
    }
    expect(labels(true)).toEqual(['on 24 Nov 1742', 'whole.relation.partner'])
    expect(labels(false)).toEqual(['', 'whole.relation.partner'])
  })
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
