import type { Alias, Family, Occupation, Person } from '@shared/types'

/**
 * Type-ahead suggestions drawn from the OPEN TREE itself: the surnames, given
 * names, places… already recorded, so a new person or a correction can be
 * typed in a few keystrokes and spelled the same way as everywhere else.
 * Purely local — nothing here ever leaves the machine.
 */
export type SuggestKind = 'surname' | 'given' | 'patronymic' | 'place' | 'occupation'

export interface SuggestEntry {
  /** The value exactly as recorded (most frequent spelling kept per variant). */
  value: string
  /** How many times it occurs in the tree — ranks the common ones first. */
  count: number
  /** Accent- and case-folded form, for matching. */
  key: string
  /** Folded words of the value — "pest" also finds "Budapest, Pest megye". */
  words: string[]
}

export interface SuggestSource {
  people: readonly Person[]
  families: readonly Family[]
  aliases: readonly Alias[]
  occupations?: readonly Pick<Occupation, 'title'>[]
}

/** Latin letters NFD does not decompose ("Łukasz" ~ "Lukasz", "Weiß" ~ "Weiss"). */
const FOLD: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ħ: 'h', ı: 'i' }

/** Lowercase, accents stripped: "Gőz" ~ "goz", "Kovács" ~ "kovacs". */
export function foldText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[ßæœøłđðþħı]/g, (c) => FOLD[c] ?? c)
}

const hasLetter = (s: string): boolean => /\p{L}/u.test(s)

/** "N.N." / "NN" — the record keeper's "unknown", not a name worth offering. */
const isPlaceholder = (s: string): boolean => foldText(s).replace(/[^\p{L}]/gu, '') === 'nn'

/** Individual given names out of a "János István" string, stray quotes and
 *  brackets ("(Pista)") trimmed off. Initials and abbreviations ("J.", "Ján.",
 *  "N.N.") are no names to suggest. */
export function givenTokens(given: string | null | undefined): string[] {
  return (given ?? '')
    .split(/\s+/)
    .filter((w) => !w.includes('.'))
    .map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''))
    .filter((w) => w.length > 1 && hasLetter(w))
}

/** Every raw value of one kind in the tree (duplicates kept — they are the counts). */
export function suggestionValues(kind: SuggestKind, src: SuggestSource): string[] {
  const out: string[] = []
  const push = (v: string | null | undefined): void => {
    const s = (v ?? '').trim().replace(/\s+/g, ' ')
    if (s && hasLetter(s) && !isPlaceholder(s)) out.push(s)
  }
  switch (kind) {
    case 'surname':
      for (const p of src.people) push(p.surname)
      for (const a of src.aliases) push(a.surname)
      break
    case 'given':
      // Call names are given names too ("Pista", "Juli").
      for (const p of src.people) {
        for (const w of givenTokens(p.givenName)) out.push(w)
        push(p.callName)
      }
      for (const a of src.aliases) for (const w of givenTokens(a.givenName)) out.push(w)
      break
    case 'patronymic':
      for (const p of src.people) push(p.patronymic)
      break
    case 'place':
      for (const p of src.people) {
        push(p.birthPlace)
        push(p.christeningPlace)
        push(p.deathPlace)
        push(p.burialPlace)
      }
      for (const f of src.families) push(f.marriagePlace)
      break
    case 'occupation':
      for (const o of src.occupations ?? []) push(o.title)
      break
  }
  return out
}

/** Distinct values with their counts, ready for matching. */
export function tally(values: Iterable<string>): SuggestEntry[] {
  const counts = new Map<string, number>()
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
  return [...counts].map(([value, count]) => {
    const key = foldText(value)
    return { value, count, key, words: key.split(/[\s,.;:()/\\-]+/).filter(Boolean) }
  })
}

/**
 * The best suggestions for what the user typed: values that START with it
 * first, then values with a later word starting with it; within each, the
 * most frequent first. Accent- and case-insensitive. The exact text already in
 * the field is never offered back, and `exclude` drops values (by folded form)
 * such as the given names a person already carries.
 */
export function matchSuggestions(
  entries: readonly SuggestEntry[],
  query: string,
  opts: { limit?: number; exclude?: Iterable<string> } = {}
): SuggestEntry[] {
  const typed = query.trim()
  const q = foldText(typed)
  if (!q) return []
  const excluded = new Set([...(opts.exclude ?? [])].map((x) => foldText(x.trim())).filter(Boolean))
  const hits: { rank: number; e: SuggestEntry }[] = []
  for (const e of entries) {
    if (e.value === typed || excluded.has(e.key)) continue
    const rank = e.key.startsWith(q) ? 0 : e.words.some((w) => w.startsWith(q)) ? 1 : -1
    if (rank >= 0) hits.push({ rank, e })
  }
  hits.sort((a, b) => a.rank - b.rank || b.e.count - a.e.count || a.e.value.localeCompare(b.e.value))
  return hits.slice(0, opts.limit ?? 8).map((h) => h.e)
}

/** Splits "János Ist" into the part to keep ("János ") and the word being typed ("Ist"). */
export function splitLastWord(value: string): { head: string; tail: string } {
  const m = /^([\s\S]*\s)?(\S*)$/.exec(value)
  return { head: m?.[1] ?? '', tail: m?.[2] ?? '' }
}

// One shared cache: every field of a form asks for the same few lists, and they
// only change when the tree does (the store hands out new arrays then).
let cache: { src: SuggestSource; byKind: Map<SuggestKind, SuggestEntry[]> } | null = null

export function suggestionEntries(kind: SuggestKind, src: SuggestSource): SuggestEntry[] {
  if (
    !cache ||
    cache.src.people !== src.people ||
    cache.src.families !== src.families ||
    cache.src.aliases !== src.aliases ||
    cache.src.occupations !== src.occupations
  ) {
    cache = { src, byKind: new Map() }
  }
  let entries = cache.byKind.get(kind)
  if (!entries) {
    entries = tally(suggestionValues(kind, src))
    cache.byKind.set(kind, entries)
  }
  return entries
}
