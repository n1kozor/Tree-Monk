import type { TFunction } from 'i18next'
import type { Person } from '@shared/types'
import { sosaPath, type CollapsedAncestor, type CollapseResult, type ParentLink } from '@/lib/pedigreeCollapse'
import { escapeHtml, reportPage } from '@/lib/report'
import { fullName, lifeYears } from '@/lib/utils'

/** Pedigree collapse on paper: every repeated ancestor, and the lines to the chosen one. */
export function collapseReport(
  t: TFunction,
  peopleById: ReadonlyMap<string, Person>,
  parents: Map<string, ParentLink>,
  { rootId, collapsed }: CollapseResult,
  facts: readonly { label: string; value: string }[],
  chosen: CollapsedAncestor | undefined
): string {
  const name = (id: string): string => {
    const person = peopleById.get(id)
    return person ? fullName(person) : '—'
  }
  const who = (id: string): string => {
    const person = peopleById.get(id)
    const years = person && lifeYears(person)
    return escapeHtml(name(id)) + (years ? ` <small>${escapeHtml(years)}</small>` : '')
  }
  const rows = collapsed.map(
    ({ personId, count, occurrences }) =>
      `<tr><td>${who(personId)}</td><td class="n">${count}</td><td class="n">${occurrences[0].gen}</td>
        <td class="soft">${occurrences.map((o) => o.sosa).join(', ')}</td></tr>`
  )
  const lines = chosen?.occurrences.map(
    ({ sosa }) => `<p><small>${sosa}</small> ${sosaPath(rootId, sosa, parents).map(who).join(' → ')}</p>`
  )
  const head = (key: string, number = true): string =>
    `<th${number ? ' class="n"' : ''}>${escapeHtml(t(key))}</th>`
  return reportPage({
    title: `${t('nav.collapse')} – ${name(rootId)}`,
    note: `${facts.map(({ label, value }) => `${label}: ${value}`).join(' · ')} · TreeMonk`,
    body: `<h2>${escapeHtml(t('collapse.found', { count: collapsed.length }))}</h2>
      <table><thead><tr>${head('collapse.person', false)}${head('collapse.times')}${head('collapse.generation')}${head('collapse.sosa', false)}</tr></thead>
      <tbody>${rows.join('')}</tbody></table>
      ${chosen && lines ? `<h2>${escapeHtml(t('collapse.pdfPaths'))}: ${escapeHtml(name(chosen.personId))}</h2>${lines.join('')}` : ''}`
  })
}
