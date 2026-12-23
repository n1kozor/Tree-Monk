import type { TFunction } from 'i18next'
import type { Person } from '@shared/types'
import type { BloodConnection } from '@/lib/bloodConnections'
import { relationName } from '@/lib/kinship'
import type { Chain } from '@/lib/relationshipPath'
import { escapeHtml, reportPage } from '@/lib/report'
import { fullName, lifeYears } from '@/lib/utils'

/** The relationship on paper: the shortest line, then every common ancestor. */
export function kinshipReport(
  t: TFunction,
  peopleById: ReadonlyMap<string, Person>,
  { ids, relations }: Chain,
  connections: readonly BloodConnection[]
): string {
  const who = (id: string): string => {
    const person = peopleById.get(id)
    if (!person) return '—'
    const years = lifeYears(person)
    return escapeHtml(fullName(person)) + (years ? ` <small>${escapeHtml(years)}</small>` : '')
  }
  const name = (id: string): string => {
    const person = peopleById.get(id)
    return person ? fullName(person) : '—'
  }
  const line = ids.map((id, i) => {
    const what = i > 0 && relationName(t, relations.slice(0, i), peopleById.get(id)?.sex ?? 'U')
    return `<li>${who(id)}${what ? ` · <span class="term">${escapeHtml(what)}</span>` : ''}</li>`
  })
  const common = connections.map(
    (c) => `<section><h3>${c.ids.map(who).join(' &amp; ')}</h3>
      ${[c.pathA, c.pathB].map((path) => `<p>${path.map(who).join(' → ')}</p>`).join('')}</section>`
  )
  const first = ids[0]
  const last = ids[ids.length - 1]
  return reportPage({
    title: `${name(first)} → ${name(last)}`,
    note: `${relationName(t, relations, peopleById.get(last)?.sex ?? 'U')} · TreeMonk`,
    body: `<h2>${escapeHtml(t('kinship.bloodShortest'))}</h2><ol>${line.join('')}</ol>
      ${common.length ? `<h2>${escapeHtml(t('kinship.bloodTitle', { count: common.length }))}</h2>${common.join('')}` : ''}`
  })
}
