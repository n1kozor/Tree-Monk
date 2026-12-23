import { closeFamily, type CloseFamily } from '@shared/closeFamily'
import { resolveAppLanguage } from '@shared/languages'
import { orderedDisplayName } from '@shared/personName'
import type { AppLanguage, Family, Person } from '@shared/types'
import { AppSettings, Families, People } from '../db/repo'
import { SITE_TEXTS, type SiteTexts } from './texts'

/** The parts of a name, of a person or of one of their other names. */
type Name = Pick<Person, 'givenName' | 'surname'> &
  Partial<Pick<Person, 'patronymic' | 'namePrefix' | 'nameSuffix'>>

/**
 * Who is in an exported page, and how they are written there. Confidential people
 * have no entry of their own: beside a relative the page says that there is
 * somebody, and nothing else about them.
 */
export interface SiteTree {
  lang: AppLanguage
  texts: SiteTexts
  /** Whose tree it is, and with whom a page begins. */
  start: Person | undefined
  /** Everybody with an entry, in alphabetical order. */
  people: Person[]
  families: Family[]
  /** Also the confidential ones. */
  byId: ReadonlyMap<string, Person>
  nameOf: (name: Name) => string
  familyOf: (p: Person) => CloseFamily
}

/** Only years, as "1860–1957"; "?" for the one that is not known. */
export function yearsOf(p: Person): string {
  const year = (date: string | null): string => /\d{4}/.exec(date ?? '')?.[0] ?? ''
  const born = year(p.birthDate) || year(p.christeningDate)
  const died = year(p.deathDate) || year(p.burialDate)
  if (!born && !died) return ''
  return died || p.deceased ? `${born || '?'}–${died || '?'}` : born
}

/**
 * `personIds` narrows the page to the people chosen in the export window; without
 * it everybody is in. A family stays as long as one of the couple does, so that a
 * marriage is not lost with a spouse who was not chosen.
 */
export function readTree(language: string, personIds?: readonly string[]): SiteTree {
  const lang = resolveAppLanguage(language)
  const chosen = personIds && new Set(personIds)
  const byId = new Map(
    People.list()
      .filter((p) => !chosen || chosen.has(p.id))
      .map((p) => [p.id, p])
  )
  const all = Families.list()

  const around = new Map<string, Family[]>()
  for (const f of all) {
    for (const id of new Set([f.husbandId, f.wifeId, ...f.childIds])) {
      if (id) around.set(id, [...(around.get(id) ?? []), f])
    }
  }
  const familyOf = (p: Person): CloseFamily => {
    const own = around.get(p.id) ?? []
    // The other families of the parents are where half-brothers and -sisters are.
    const parents = own.filter((f) => f.childIds.includes(p.id)).flatMap((f) => [f.husbandId, f.wifeId])
    const near = new Set([...own, ...parents.flatMap((id) => (id && around.get(id)) || [])])
    return closeFamily(p.id, [...near], byId)
  }

  const nameOf = (name: Name): string =>
    [name.namePrefix, orderedDisplayName(name, lang === 'hu'), name.nameSuffix].filter(Boolean).join(' ') || '—'
  const compare = new Intl.Collator(lang).compare
  const people = [...byId.values()]
    .filter((p) => !p.isPrivate)
    .sort((a, b) => compare(a.surname, b.surname) || compare(a.givenName, b.givenName) || compare(yearsOf(a), yearsOf(b)))
  const start = byId.get(AppSettings.get('default_root_person_id') ?? '')

  return {
    lang,
    texts: SITE_TEXTS[lang],
    start: start?.isPrivate ? undefined : start,
    people,
    families: all.filter((f) => [f.husbandId, f.wifeId].some((id) => id && byId.has(id))),
    byId,
    nameOf,
    familyOf
  }
}

/** "Vadas Réka családfája", or just "Családfa". */
export const titleOf = ({ texts, start, nameOf }: SiteTree): string =>
  start ? texts.titleOf.replace('#', () => nameOf(start)) : texts.title

/** "535 személy, 130 család". */
export function sizeOf({ lang, texts, people, families }: SiteTree): string {
  const rule = new Intl.PluralRules(lang)
  const number = new Intl.NumberFormat(lang)
  const count = (forms: SiteTexts['people'], n: number): string =>
    (forms[rule.select(n)] ?? forms.other ?? '#').replace('#', number.format(n))
  return `${count(texts.people, people.length)}, ${count(texts.families, families.length)}`
}

/** The two-letter and three-letter letters of the Hungarian alphabet. */
const HUNGARIAN = /^(dzs|cs|dz|gy|ly|ny|sz|ty|zs)/i

const bases = new Map<AppLanguage, Intl.Collator>()

/** Whether two letters are one to the alphabet, whatever accents they have. */
function sameLetter(a: string, b: string, lang: AppLanguage): boolean {
  const base = bases.get(lang) ?? new Intl.Collator(lang, { sensitivity: 'base' })
  bases.set(lang, base)
  return base.compare(a, b) === 0
}

/** The letter under which a word is looked up in a printed register. */
export function letterOf(word: string, lang: AppLanguage): string {
  const first = (lang === 'hu' && HUNGARIAN.exec(word)?.[0]) || Array.from(word)[0]
  // Accents that the alphabet does not count: Á is under A, but Ö is not under O.
  const bare = first.normalize('NFD').replace(/\p{M}/gu, '')
  const letter = sameLetter(bare, first, lang) ? bare : first
  return letter[0].toLocaleUpperCase(lang) + letter.slice(1).toLocaleLowerCase(lang)
}

/** People under their letters. */
export function byLetter({ lang, people }: SiteTree): { letter: string; people: Person[] }[] {
  const groups: { letter: string; people: Person[] }[] = []
  for (const p of people) {
    const letter = letterOf(p.surname.trim() || p.givenName.trim() || '—', lang)
    const last = groups.at(-1)
    if (last && sameLetter(last.letter, letter, lang)) last.people.push(p)
    else groups.push({ letter, people: [p] })
  }
  return groups
}
