import { childrenOf, spouseIn } from '@shared/closeFamily'
import type { EventRecord, Family, Person } from '@shared/types'
import { Aliases, Attributes, Events, Godparents, Occupations, Witnesses } from '../db/repo'
import { escapeHtml as esc, LOGO, pageHtml } from '../pageLook'
import { dateWords, periodWords } from './dateWords'
import { byLetter, readTree, sizeOf, titleOf, yearsOf, type SiteTree } from './tree'

const STYLE = `
html, body { height: 100%; }
body { display: grid; grid-template: auto minmax(0, 1fr) / 21rem minmax(0, 1fr); }
body > header { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .75rem; padding: .625rem 1.25rem; border-bottom: 1px solid var(--line); }
body > header a.home { display: flex; align-items: center; gap: .75rem; min-width: 0; font-size: 1.125rem; font-weight: 600; }
body > header a.home span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
body > header .made { margin-left: auto; }
body > header .names { display: none; }
nav { overflow-y: auto; scroll-padding: 4.5rem 0 1rem; padding: 0 .625rem 2rem; border-right: 1px solid var(--line); font-size: .9375rem; }
.find { position: sticky; top: 0; z-index: 1; margin: 0 -.625rem; padding: 1rem .875rem .625rem; background: linear-gradient(var(--page) 75%, transparent); }
.find input { display: block; width: 100%; height: 2.375rem; padding: 0 .875rem; font: inherit; color: inherit; background: var(--card); border: 1px solid var(--line); border-radius: 12px; }
.find input:focus { outline: 2px solid var(--brand); outline-offset: 0; border-color: transparent; }
.find input::-webkit-search-cancel-button { filter: grayscale(1); }
nav h2 { padding: .875rem .625rem .25rem; font-size: .8125rem; color: var(--link); }
nav section { content-visibility: auto; contain-intrinsic-size: auto 20rem; }
nav li a { display: flex; align-items: center; gap: .625rem; padding: .25rem .625rem; border-radius: 10px; }
nav li a span { flex: 1; min-width: 0; }
nav li a:hover { background: var(--card); color: inherit; }
nav li a[aria-current] { background: var(--wash); color: var(--link); font-weight: 600; }
nav p { padding: .5rem .625rem; color: var(--soft); }
main { overflow-y: auto; padding: 1.5rem 2rem 4rem; scroll-padding-top: 1.5rem; }
article { display: none; max-width: 52rem; margin: 0 auto; }
article:target { display: block; }
article > .who { display: flex; align-items: center; gap: 1rem; margin-bottom: 1.25rem; }
article > .who::before { width: 4rem; height: 4rem; }
article > .who p { color: var(--soft); }
dl { display: grid; grid-template-columns: 10rem minmax(0, 1fr); align-items: baseline; gap: .625rem 1.5rem; padding: 1.125rem 1.25rem; }
dl + dl { margin-top: 1rem; }
dt { color: var(--soft); }
dd { overflow-wrap: break-word; }
dd small { white-space: nowrap; }
dd a.who { font-weight: 500; }
dd a.who::before { margin-right: .625rem; }
dd li + li { margin-top: .375rem; }
.notes { white-space: pre-wrap; }
@media (max-width: 47.9375rem) {
  html, body { height: auto; }
  html { scroll-padding-top: 4.5rem; }
  body { display: block; }
  body > header { position: sticky; top: 0; z-index: 2; flex-wrap: nowrap; padding: .5rem 1rem; background: color-mix(in srgb, var(--page) 82%, transparent); -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px); }
  body > header small { display: none; }
  body > header .names { display: block; margin-left: auto; padding: .375rem .75rem; font-weight: 500; color: var(--link); background: var(--wash); border-radius: 10px; }
  nav { display: none; border: 0; }
  nav:target { display: block; }
  nav:target ~ main { display: none; }
  .find { position: static; }
  nav li a { padding-block: .4375rem; }
  main { padding: 1.25rem 1rem 3rem; }
  dl { grid-template-columns: minmax(0, 1fr); gap: 0; }
  dd + dt { margin-top: .75rem; }
}
@media print {
  html, body { display: block; height: auto; }
  body > header, nav { display: none; }
  main { overflow: visible; padding: 0; }
  dl.card { padding: .5rem 0; border-width: 1px 0 0; border-radius: 0; break-inside: avoid; }
  dl + dl { margin-top: 0; }
}
`

/** Without a script the page still works: the names are links to the people. */
const SCRIPT = `
(function () {
  var plain = function (s) { return s.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '') }
  var all = function (selector, root) { return Array.prototype.slice.call(root.querySelectorAll(selector)) }
  var field = document.querySelector('nav input')
  var none = document.querySelector('nav p')
  var links = {}
  var groups = all('nav section', document).map(function (el) {
    return { el: el, rows: all('a', el).map(function (a) {
      links[a.hash] = a
      return { el: a.parentNode, text: plain(a.textContent + ' ' + (a.title || '')) }
    }) }
  })
  field.addEventListener('input', function () {
    var words = plain(field.value).split(/\\s+/).filter(Boolean)
    var found = false
    groups.forEach(function (group) {
      var some = false
      group.rows.forEach(function (row) {
        var fits = words.every(function (w) { return row.text.indexOf(w) >= 0 })
        row.el.hidden = !fits
        some = some || fits
      })
      group.el.hidden = !some
      found = found || some
    })
    none.hidden = found
  })
  field.addEventListener('keydown', function (e) {
    var first = e.key === 'Enter' && document.querySelector('nav li:not([hidden]) a')
    if (first) location.hash = first.hash
  })
  var current
  var show = function () {
    if (current) current.removeAttribute('aria-current')
    current = links[location.hash]
    if (!current) return
    current.setAttribute('aria-current', 'page')
    current.scrollIntoView({ block: 'nearest' })
    document.title = current.firstChild.textContent + ' – ' + title
  }
  var title = document.title
  addEventListener('hashchange', show)
  if (!location.hash) location.replace(document.querySelector('a.home').hash)
  show()
})()
`

const anchor = (p: Person): string => `p-${esc(p.id)}`

/** Puts the picture of a man or of a woman before a name. */
const who = (p: Person): string => `class="who${p.sex === 'M' ? ' m' : p.sex === 'F' ? ' f' : ''}"`

const years = (p: Person): string => (yearsOf(p) ? ` <small>${yearsOf(p)}</small>` : '')

/** Everything recorded about somebody, as an entry of the page. */
function entry(p: Person, tree: SiteTree, familyEvents: ReadonlyMap<string, EventRecord[]>): string {
  const { lang, texts, byId, nameOf } = tree

  const row = (label: string, value: string): string => (value ? `<dt>${esc(label)}</dt><dd>${value}</dd>\n` : '')
  const facts = (label: string, ...parts: (string | null)[]): string => row(label, esc(parts.filter(Boolean).join(', ')))
  const list = (rows: string[]): string => (rows.length > 1 ? `<ul>${rows.map((r) => `<li>${r}</li>`).join('')}</ul>` : (rows[0] ?? ''))
  const group = (...rows: string[]): string => (rows.join('') ? `<dl class="card">\n${rows.join('')}</dl>\n` : '')
  const lower = (s: string): string => s.charAt(0).toLocaleLowerCase(lang) + s.slice(1)

  /** Somebody else in the page; nothing for one who is not in it. */
  const person = (id: string | null | undefined, note?: string): string[] => {
    const other = byId.get(id ?? '')
    if (!other) return []
    if (other.isPrivate) return [`<small>${esc(texts.confidential)}</small>`]
    return [`<a href="#${anchor(other)}" ${who(other)}>${esc(nameOf(other))}</a>${years(other)}${note ? ` <small>(${esc(note)})</small>` : ''}`]
  }
  const people = (label: string, ids: readonly string[]): string => row(label, list(ids.flatMap((id) => person(id))))

  const event = (e: EventRecord): string =>
    facts(
      texts.events[e.type] ?? e.type.charAt(0).toLocaleUpperCase(lang) + e.type.slice(1),
      e.value,
      periodWords(e.date, e.endDate, lang),
      e.place
    )

  const parent = (f: Family, side: 'father' | 'mother'): string[] => {
    const relation = f.childRelations?.[p.id]?.[side]
    return person(side === 'father' ? f.husbandId : f.wifeId, relation ? texts.asParent[relation] : undefined)
  }

  const spouseLabel = (f: Family, spouse: Person | undefined): string => {
    if (f.relationship === 'none') return texts.otherParent
    if (f.relationship) return texts.partner
    return spouse?.sex === 'M' ? texts.husband : spouse?.sex === 'F' ? texts.wife : texts.spouse
  }

  const union = (f: Family): string => {
    const spouse = spouseIn(f, p.id)
    return group(
      row(spouseLabel(f, byId.get(spouse ?? '')), list(person(spouse))),
      facts(texts.marriage, dateWords(f.marriageDate, lang), f.marriagePlace),
      ...(familyEvents.get(f.id) ?? []).map(event),
      people(texts.marriageWitnesses, Witnesses.forOwner('family', f.id)),
      row(
        texts.children,
        list(
          childrenOf(f, byId).flatMap((c) => {
            const relation = Object.values(f.childRelations?.[c.id] ?? {}).find(Boolean)
            return person(c.id, relation ? texts.asChild[relation] : undefined)
          })
        )
      )
    )
  }

  const { parents, siblings, halfSiblings, unions } = tree.familyOf(p)

  return `<article id="${anchor(p)}">
<div ${who(p)}><div><h1>${esc(nameOf(p))}</h1><p>${yearsOf(p)}</p></div></div>
${group(
  facts(texts.callName, p.callName),
  ...Aliases.forPerson(p.id).map((a) => facts(texts.alias[a.kind ?? 'plain'] ?? texts.alias.plain, nameOf(a))),
  facts(
    texts.birth,
    dateWords(p.birthDate, lang),
    p.birthPlace,
    p.stillborn ? lower(texts.stillborn) : null,
    p.illegitimate ? lower(texts.illegitimate) : null
  ),
  facts(texts.christening, dateWords(p.christeningDate, lang), p.christeningPlace),
  facts(texts.death, dateWords(p.deathDate, lang), p.deathPlace),
  facts(texts.burial, dateWords(p.burialDate, lang), p.burialPlace)
)}${group(
    row(texts.parents, list(parents.flatMap((f) => [...parent(f, 'father'), ...parent(f, 'mother')]))),
    people(
      texts.siblings,
      siblings.map((s) => s.id)
    ),
    people(
      texts.halfSiblings,
      halfSiblings.flatMap((h) => h.children.map((c) => c.id))
    )
  )}${unions.map(union).join('')}${group(
    facts(texts.religion, p.religion),
    row(
      texts.occupation,
      list(
        Occupations.forPerson(p.id)
          .filter((o) => o.title)
          .map((o) => {
            const when = periodWords(o.startDate, o.endDate, lang)
            return esc(o.title) + (when && ` <small>${when}</small>`)
          })
      )
    ),
    ...Events.forPerson(p.id).map(event),
    ...Attributes.forPerson(p.id).map((a) => facts(a.key, a.value))
  )}${group(
    people(texts.godparents, Godparents.forPerson(p.id)),
    people(texts.christeningWitnesses, Witnesses.forOwner('person', p.id))
  )}${group(p.notes?.trim() ? `<dt>${esc(texts.notes)}</dt><dd class="notes">${esc(p.notes.trim())}</dd>\n` : '')}</article>
`
}

/**
 * The tree as one HTML file: on the left everybody by name, on the right whoever
 * was chosen, with links to their relatives. It opens in any browser, without a
 * server and without the internet, on a telephone too. Pictures are left out, for
 * the size.
 */
export function websiteHtml(language: string, personIds?: readonly string[]): string {
  const tree = readTree(language, personIds)
  const { lang, texts, people, nameOf } = tree
  const title = titleOf(tree)
  const first = tree.start ?? people[0]

  const familyEvents = new Map<string, EventRecord[]>()
  for (const e of Events.forAllFamilies()) familyEvents.set(e.ownerId, [...(familyEvents.get(e.ownerId) ?? []), e])

  const others = new Map<string, string[]>()
  for (const a of Aliases.all()) others.set(a.personId, [...(others.get(a.personId) ?? []), nameOf(a)])
  /** Other names, which the search finds too. */
  const known = (p: Person): string => {
    const names = [p.callName, ...(others.get(p.id) ?? [])].filter(Boolean).join(', ')
    return names ? ` title="${esc(names)}"` : ''
  }

  const names = byLetter(tree)
    .map(
      ({ letter, people }) => `<section>
<h2>${esc(letter)}</h2>
<ul>
${people.map((p) => `<li><a href="#${anchor(p)}" ${who(p)}${known(p)}><span>${esc(nameOf(p))}</span>${years(p)}</a></li>`).join('\n')}
</ul>
</section>`
    )
    .join('\n')

  return pageHtml({
    lang,
    title,
    css: STYLE,
    script: SCRIPT,
    body: `<header>
<a class="home" href="${first ? `#${anchor(first)}` : '#'}">${LOGO}<span>${esc(title)}</span></a>
<small>${esc(sizeOf(tree))}</small>
<small class="made">TreeMonk, ${esc(dateWords(new Date().toISOString().slice(0, 10), lang))}</small>
<a class="names" href="#names">${esc(texts.names)}</a>
</header>
<nav id="names" aria-label="${esc(texts.names)}">
<div class="find"><input type="search" placeholder="${esc(texts.find)}" aria-label="${esc(texts.find)}" autocomplete="off"></div>
<p hidden>${esc(texts.none)}</p>
${names}
</nav>
<main>
${people.map((p) => entry(p, tree, familyEvents)).join('')}</main>`
  })
}
