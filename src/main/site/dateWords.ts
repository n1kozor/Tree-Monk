import { normalizeDate, readDate, type DateQualifier } from '@shared/dates'
import type { AppLanguage } from '@shared/types'

/** # and ## stand for the dates. Three forms — for a year, a month and a day —
 *  where the language puts an article before some of them. */
type Form = string | [year: string, month: string, day: string]

const AROUND: Record<AppLanguage, Record<DateQualifier, Form>> = {
  hu: { ABT: 'kb. #', BEF: '# előtt', AFT: '# után', BET: '# és ## között' },
  en: { ABT: 'about #', BEF: 'before #', AFT: 'after #', BET: 'between # and ##' },
  de: {
    ABT: ['um #', 'um #', 'um den #'],
    BEF: ['vor #', 'vor #', 'vor dem #'],
    AFT: ['nach #', 'nach #', 'nach dem #'],
    BET: ['zwischen # und ##', 'zwischen # und ##', 'zwischen dem # und dem ##']
  },
  fr: {
    ABT: ['vers #', 'vers #', 'vers le #'],
    BEF: ['avant #', 'avant #', 'avant le #'],
    AFT: ['après #', 'après #', 'après le #'],
    BET: ['entre # et ##', 'entre # et ##', 'entre le # et le ##']
  },
  it: {
    ABT: ['verso il #', 'verso #', 'verso il #'],
    BEF: ['prima del #', 'prima di #', 'prima del #'],
    AFT: ['dopo il #', 'dopo #', 'dopo il #'],
    BET: ['tra il # e il ##', 'tra # e ##', 'tra il # e il ##']
  },
  es: {
    ABT: ['hacia #', 'hacia #', 'hacia el #'],
    BEF: ['antes de #', 'antes de #', 'antes del #'],
    AFT: ['después de #', 'después de #', 'después del #'],
    BET: ['entre # y ##', 'entre # y ##', 'entre el # y el ##']
  },
  ru: { ABT: 'около #', BEF: 'до #', AFT: 'после #', BET: 'между # и ##' },
  pl: { ABT: 'ok. #', BEF: 'przed #', AFT: 'po #', BET: 'między # a ##' },
  pt: { ABT: 'por volta de #', BEF: 'antes de #', AFT: 'depois de #', BET: 'entre # e ##' }
}

/** In these a month changes its ending after "before" or "between", which the
 *  built-in formats cannot do: it is written as a number there. */
const INFLECTED: readonly AppLanguage[] = ['ru', 'pl']

const formats = new Map<string, Intl.DateTimeFormat>()

function format(lang: AppLanguage, withDay: boolean, date: Date): string {
  const key = `${lang} ${withDay}`
  let f = formats.get(key)
  if (!f) {
    f = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, {
      year: 'numeric',
      month: 'long',
      day: withDay ? 'numeric' : undefined,
      timeZone: 'UTC'
    })
    formats.set(key, f)
  }
  const words = f.format(date)
  return lang === 'fr' ? words.replace(/^1 /, '1er ') : words
}

/** One date without a qualifier; whatever is not a date stays as it was typed. */
function plain(raw: string, lang: AppLanguage, qualified: boolean): { words: string; precision: 0 | 1 | 2 } {
  const julian = /^(.*?)\s*\(J\)$/.exec(raw)
  const text = julian ? julian[1] : raw
  const mark = julian ? ' (J)' : ''
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(normalizeDate(text))
  if (!m) return { words: raw, precision: 0 }
  const [, year, month, day] = m
  if (!month) return { words: year + mark, precision: 0 }
  const date = new Date(0)
  date.setUTCFullYear(Number(year), Number(month) - 1, Number(day ?? 1))
  // A day that does not exist, like 31 February, would move on to the next month.
  if (date.getUTCMonth() !== Number(month) - 1) return { words: raw, precision: 0 }
  if (!day && qualified && INFLECTED.includes(lang)) return { words: `${month}.${year}${mark}`, precision: 1 }
  return { words: format(lang, !!day, date) + mark, precision: day ? 2 : 1 }
}

/** A recorded date as one would read it out: "1959. május 2.", "vor dem 5. März 1850". */
export function dateWords(raw: string | null | undefined, lang: AppLanguage): string {
  const { qual, core, end } = readDate(raw)
  if (!core) return ''
  const from = plain(core, lang, !!qual)
  if (!qual) return from.words
  const form = AROUND[lang][qual]
  const pattern = typeof form === 'string' ? form : form[from.precision]
  return pattern.replace('##', () => plain(end ?? '', lang, true).words).replace('#', () => from.words)
}

/** From one date to another; the second one may be missing. */
export function periodWords(from: string | null, to: string | null, lang: AppLanguage): string {
  const [a, b] = [dateWords(from, lang), dateWords(to, lang)]
  if (!a || !b) return a || (b && `–${b}`)
  return /^\d{4}$/.test(a) && /^\d{4}$/.test(b) ? `${a}–${b}` : `${a} – ${b}`
}
