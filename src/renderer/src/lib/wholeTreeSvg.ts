import type { Family, Person, TreeExportPiece } from '@shared/types'
import { escapeXml, fitLabel, type MeasureText } from './familyTemplates'
import { fullName, yearOf } from './utils'
import type { WholeLayout } from './wholeTree'

export function wholeTreeSvg(layout: WholeLayout, people: Person[], families: Family[], options: {
  title: string; dates: boolean; places: boolean; hideLiving: boolean; family: string; fontCss: string
  compact?: boolean
  t: (key: string, values?: Record<string, unknown>) => string; measure: MeasureText
}): { defs: string; pieces: TreeExportPiece[]; svg: string; minNameSize: number } {
  const { t, measure } = options
  const peopleById = new Map(people.map(p => [p.id, p]))
  const familiesById = new Map(families.map(f => [f.id, f]))
  const familyNumbers = new Map(layout.nodes.filter(n => n.kind === 'family').map((n, i) => [n.refId, i + 1]))
  const familyLinks = new Map<string, number[]>()
  for (const edge of layout.edges) {
    const id = (edge.childId ? edge.target : edge.source).slice('person:'.length)
    const number = familyNumbers.get(edge.familyId)!
    if (!familyLinks.has(id)) familyLinks.set(id, [])
    if (!familyLinks.get(id)!.includes(number)) familyLinks.get(id)!.push(number)
  }
  const colours = ['#527b76', '#786393', '#a16e42', '#58768e', '#97717e', '#718344']
  const familyColour = (id: string): string => colours[(familyNumbers.get(id)! - 1) % colours.length]
  const esc = escapeXml
  const font = `font-family="${esc(options.family)}"`
  const pieces: TreeExportPiece[] = []
  let minNameSize = 18
  const add = (x: number, y: number, w: number, h: number, svg: string): void => { pieces.push({ x, y, w, h, svg }) }
  const text = (value: string, x: number, y: number, width: number, height: number, size: number, bold = false, lines = 1): string => {
    if (!value.trim()) return ''
    const fit = fitLabel(value, width, height, size, (s, px) => measure(s, px, bold), lines)
    return `<text ${font} font-size="${fit.size}" font-weight="${bold ? 600 : 400}" fill="${bold ? '#163f40' : '#475569'}">${fit.lines.map((line, i) => `<tspan x="${x}" y="${y + fit.size + i * fit.size * 1.25}">${esc(line)}</tspan>`).join('')}</text>`
  }
  add(32, 18, layout.width - 64, 80, text(options.title, 32, 18, layout.width - 64, 42, 30, true) + text(t(options.compact ? 'whole.compactLegend' : 'whole.legend'), 32, 65, layout.width - 64, 30, 12))
  layout.groups.forEach((g, index) => add(g.x, g.y, g.width, g.height,
    `<rect x="${g.x}" y="${g.y}" width="${g.width}" height="${g.height}" rx="12" fill="#fafbf9" stroke="#d5dedb"/>` +
    text(t('whole.group', { n: index + 1, count: g.count }), g.x + 16, g.y + 12, g.width - 32, 22, 12, true)))
  for (const edge of layout.edges) {
    const relation = edge.childId ? familiesById.get(edge.familyId)?.childRelations?.[edge.childId] : undefined
    const special = relation && (relation.father || relation.mother)
    const role = relation ? [relation.father && t(`board.wizard.v2.type.${relation.father}`), relation.mother && t(`board.wizard.v2.type.${relation.mother}`)].filter(Boolean).join(' / ') : ''
    const xs = edge.points.map(p => p.x), ys = edge.points.map(p => p.y)
    const path = edge.points.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ')
    add(Math.min(...xs) - 4, Math.min(...ys) - 4, Math.max(...xs) - Math.min(...xs) + 8, Math.max(...ys) - Math.min(...ys) + 8,
      (options.compact ? `<path d="${path}" fill="none" stroke="#fafbf9" stroke-width="5"/>` : '') +
      `<path data-family-edge="${esc(edge.familyId)}" d="${path}" fill="none" stroke="${options.compact ? familyColour(edge.familyId) : special ? '#97722c' : '#638682'}" stroke-width="1.7" stroke-linejoin="round" ${special ? 'stroke-dasharray="6 4"' : ''}><title>${esc(role || t(edge.childId ? 'whole.childLink' : 'whole.partnerLink'))}</title></path>`)
  }
  if (options.compact) for (const edge of layout.edges) if (edge.childId) {
    const end = edge.points[edge.points.length - 1]
    add(end.x - 5, end.y, 10, 10, `<path data-child-arrow="${esc(edge.familyId)}" d="M ${end.x - 4} ${end.y + 9} L ${end.x} ${end.y} L ${end.x + 4} ${end.y + 9} Z" fill="${familyColour(edge.familyId)}"/>`)
  }
  for (const node of layout.nodes) {
    const { x, y, width: w, height: h } = node
    if (node.kind === 'person') {
      const person = peopleById.get(node.refId)!
      const hidden = options.hideLiving && !person.deceased && !person.deathDate
      const name = hidden ? t('whole.living') : fullName(person) || t('common.unknown')
      const fit = fitLabel(name, w - 24, 46, 18, (value, size) => measure(value, size, true), 2)
      minNameSize = Math.min(minNameSize, fit.size)
      const dates = hidden || !options.dates ? '' : [person.birthDate ? `* ${yearOf(person.birthDate)}` : '', person.deathDate ? `† ${yearOf(person.deathDate)}` : person.deceased ? '†' : ''].filter(Boolean).join('   ')
      const place = hidden || !options.places ? '' : person.birthPlace || person.deathPlace || ''
      const color = person.sex === 'M' ? '#3d827d' : person.sex === 'F' ? '#b5727e' : '#7b8490'
      add(x, y, w, h, `<g data-person="${esc(person.id)}"><title>${esc(name)}</title><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="white" stroke="#b8cbc5"/><path d="M ${x + 8} ${y + 1} H ${x + w - 8}" stroke="${color}" stroke-width="3"/>` +
        text(name, x + 12, y + 10, w - 24, 46, 18, true, 2) + text(dates, x + 12, y + 60, w - 24, 18, 14) + text(place, x + 12, y + 82, w - 24, 18, 11) +
        (options.compact && familyLinks.has(person.id) ? text(`${t('whole.family')}: ${familyLinks.get(person.id)!.sort((a, b) => a - b).join(', ')}`, x + 12, y + 105, w - 24, 16, 11) : '') + '</g>')
    } else {
      const family = familiesById.get(node.refId)!
      const kind = t(`whole.relation.${family.relationship || 'marriage'}`)
      const label = `${t('whole.family')} ${familyNumbers.get(family.id)} · ${kind}`
      const livingPartner = [family.husbandId, family.wifeId].some(id => { const p = id ? peopleById.get(id) : undefined; return p && !p.deceased && !p.deathDate })
      const date = options.dates && !(options.hideLiving && livingPartner) ? family.marriageDate || '' : ''
      add(x, y, w, h, `<g data-union="${esc(family.id)}"><title>${esc(label)}</title><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="#edf4ed" stroke="#91aaa0"/>` + text(label, x + 10, y + 8, w - 20, 28, 11, true, 2) + text(date, x + 10, y + 42, w - 20, 16, 10) + '</g>')
    }
  }
  const defs = `<style>${options.fontCss}</style>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}"><defs>${defs}</defs><rect width="100%" height="100%" fill="white"/>${pieces.map(p => p.svg).join('')}</svg>`
  return { defs, pieces, svg, minNameSize }
}
