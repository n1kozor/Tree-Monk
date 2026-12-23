import type { Person } from '@shared/types'
import { Events } from '../db/repo'
import { escapeHtml as esc, LOGO, pageHtml } from '../pageLook'
import { dateWords } from './dateWords'
import { byLetter, readTree, sizeOf, titleOf, yearsOf, type SiteTree } from './tree'

const STYLE = `
body { max-width: 72rem; margin: 0 auto; padding: 1.75rem 1.5rem 4rem; font-size: .9375rem; line-height: 1.4; }
header { display: flex; align-items: center; gap: .875rem; margin-bottom: 1.25rem; }
header p, .legend { color: var(--soft); }
.logo { width: 2.75rem; height: 2.75rem; }
section { padding: 1.25rem 1.5rem 1.5rem; }
section + section { margin-top: 1.25rem; }
h2 { margin-bottom: .375rem; break-after: avoid; }
.columns { columns: 18rem auto; column-gap: 2rem; }
h3 { padding: .75rem 0 .25rem; color: var(--link); break-after: avoid; }
li { break-inside: avoid; padding-left: 1.25rem; text-indent: -1.25rem; }
.places li { display: grid; grid-template-columns: 1.875rem 2.5rem 1fr; padding: 0; text-indent: 0; }
i { font-style: normal; }
@media print {
  body { max-width: none; padding: 0; font-size: 8.5pt; line-height: 1.3; }
  section.card { padding: 0; border: 0; }
  .columns { columns: 3; column-gap: 7mm; }
  h2 { padding-bottom: .375rem; border-bottom: 1px solid var(--line); }
  .places { break-before: page; }
  .places .columns { break-before: auto; }
}
`

/** The signs genealogists put before a date. */
const SIGNS = { birth: '*', christening: '~', marriage: '⚭', death: '†', burial: '▭', residence: '⌂' } as const

interface PlaceEntry {
  who: string
  year: string
  /** More than one where, say, the christening was in the year of the birth. */
  signs: string
}

const yearIn = (date: string | null): string => /\d{4}/.exec(date ?? '')?.[0] ?? ''

/** What happened at each place, the places in alphabetical order. */
function eventsByPlace({ lang, people, families, byId, nameOf }: SiteTree): [string, PlaceEntry[]][] {
  const places = new Map<string, Map<string, PlaceEntry>>()
  /** `id` is of the person, or of the family where a couple married. */
  const add = (place: string | null, kind: keyof typeof SIGNS, id: string, who: string, date: string | null): void => {
    const name = place?.trim()
    if (!name) return
    const year = yearIn(date)
    const entries = places.get(name) ?? new Map<string, PlaceEntry>()
    places.set(name, entries)
    const entry = entries.get(`${id} ${year}`) ?? { who, year, signs: '' }
    if (!entry.signs.includes(SIGNS[kind])) entry.signs += SIGNS[kind]
    entries.set(`${id} ${year}`, entry)
  }
  for (const p of people) {
    const who = nameOf(p)
    add(p.birthPlace, 'birth', p.id, who, p.birthDate)
    add(p.christeningPlace, 'christening', p.id, who, p.christeningDate)
    for (const e of Events.forPerson(p.id)) if (e.type === 'residence') add(e.place, 'residence', p.id, who, e.date)
    add(p.deathPlace, 'death', p.id, who, p.deathDate)
    add(p.burialPlace, 'burial', p.id, who, p.burialDate)
  }
  for (const f of families) {
    const couple = [f.husbandId, f.wifeId]
      .map((id) => byId.get(id ?? ''))
      .filter((p): p is Person => !!p && !p.isPrivate)
    if (couple.length) add(f.marriagePlace, 'marriage', f.id, couple.map(nameOf).join(' – '), f.marriageDate)
  }
  const compare = new Intl.Collator(lang).compare
  return [...places]
    .sort(([a], [b]) => compare(a, b))
    .map(([place, entries]) => [
      place,
      [...entries.values()].sort((a, b) => (a.year || '9999').localeCompare(b.year || '9999') || compare(a.who, b.who))
    ])
}

/** Everybody by name, and every place with what happened there: an index to be
 *  printed, like the ones at the end of a family book. */
export function registerHtml(language: string, personIds?: readonly string[]): string {
  const tree = readTree(language, personIds)
  const { lang, texts, nameOf } = tree

  const name = (p: Person): string => {
    const more = [yearsOf(p), p.birthPlace?.split(',')[0].trim()].filter(Boolean).join(', ')
    return `<li>${esc(nameOf(p))}${more && ` <small>${esc(more)}</small>`}</li>`
  }
  const block = (heading: string, rows: string[]): string => `<h3>${esc(heading)}</h3>\n<ul>\n${rows.join('\n')}\n</ul>`

  const legend: Record<keyof typeof SIGNS, string> = { ...texts, residence: texts.events.residence }
  const signs = Object.entries(SIGNS).map(([kind, sign]) => `${sign} ${legend[kind as keyof typeof SIGNS]}`)

  return pageHtml({
    lang,
    title: `${titleOf(tree)} – ${texts.indexTitle}`,
    css: STYLE,
    body: `<header>
${LOGO}
<div>
<h1>${esc(titleOf(tree))}</h1>
<p>${esc([texts.indexTitle, sizeOf(tree), `TreeMonk, ${dateWords(new Date().toISOString().slice(0, 10), lang)}`].join(' · '))}</p>
</div>
</header>
<main>
<section class="card">
<h2>${esc(texts.names)}</h2>
<div class="columns">
${byLetter(tree)
  .map(({ letter, people }) => block(letter, people.map(name)))
  .join('\n')}
</div>
</section>
<section class="card places">
<h2>${esc(texts.places)}</h2>
<p class="legend">${esc(signs.join('   '))}</p>
<div class="columns">
${eventsByPlace(tree)
  .map(([place, entries]) =>
    block(
      place,
      entries.map(({ signs, who, year }) => `<li><i>${signs}</i><small>${year}</small><span>${esc(who)}</span></li>`)
    )
  )
  .join('\n')}
</div>
</section>
</main>`
  })
}
