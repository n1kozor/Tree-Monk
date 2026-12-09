import { norm } from './nameMatch'
import { countryCode } from './placeNormalize'
import { religionConceptOf, religionLabel, withinOneEdit } from './religionConcepts'
import type { ValueCount, ValueGroup, ValueGroupReason, ValueKind } from './types'

/**
 * Pure grouping logic of the data-cleanup wizard: which spellings of a field
 * probably mean the same value. No database here (unit-tested on its own); the
 * main process feeds it the tree's distinct values with their counts.
 *
 * Every kind starts from a "primary key" that folds away what never changes
 * meaning, then some kinds link keys that are close enough to ask about:
 *
 *   surname / given name  case, accents, y→i, w→v      "Kovács" = "KOVACS"
 *   religion              the denomination dictionary  "r.k." = "Roman Catholic"
 *   occupation            case, accents, one-letter typos  "földmíves" ~ "földműves"
 *   place                 per-part folding, the country in any language, and
 *                         the place standardization's own canonical pointers
 *
 * The result is only a SUGGESTION. Each group says how sure it is (`same` when
 * only case, spacing or punctuation differ) and why, and the user picks the
 * final spelling.
 */

/**
 * Name key: lowercase, no accents, Hungarian y→i / w→v. Shared with the older
 * name-variant scan, so groups the user hid there stay hidden here.
 */
export const nameFold = (s: string): string => norm(s).replace(/y/g, 'i').replace(/w/g, 'v')

/** Identical except for case, spacing and punctuation (accents still count). */
const caseFold = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** 1 if the value carries an accent: preferred as canonical when counts tie. */
const accentRank = (s: string): number => (s.normalize('NFD').replace(/[̀-ͯ]/g, '') !== s ? 1 : 0)

/** ALL CAPS of at least three letters: an import artefact, rarely the form to keep. */
const isShouting = (s: string): boolean => {
  const letters = s.replace(/[^\p{L}]/gu, '')
  return letters.length >= 3 && s === s.toUpperCase() && s !== s.toLowerCase()
}

/** Place key: every comma part folded; the last part by country when known. */
export function placeKey(value: string): string {
  const parts = value
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  if (!parts.length) return ''
  const keys = parts.map((p) => norm(p))
  const cc = countryCode(parts[parts.length - 1])
  if (cc) keys[keys.length - 1] = `@${cc}`
  return keys.filter(Boolean).join('|')
}

/** The key two spellings must share to be the same value without any typo or gazetteer link. */
export function valueKey(kind: ValueKind, value: string): string {
  switch (kind) {
    case 'surname':
    case 'givenName':
      return nameFold(value)
    case 'religion': {
      const c = religionConceptOf(value)
      if (c) return `rel:${c.id}`
      const f = norm(value)
      return f ? `f:${f}` : ''
    }
    case 'occupation': {
      const f = norm(value)
      return f ? `f:${f}` : ''
    }
    case 'place':
      return placeKey(value)
  }
}

/** Disjoint sets over primary keys. */
class UnionFind {
  private parent = new Map<string, string>()
  find(x: string): string {
    let p = this.parent.get(x) ?? x
    if (p !== x) {
      p = this.find(p)
      this.parent.set(x, p)
    }
    return p
  }
  union(a: string, b: string): void {
    const ra = this.find(a)
    const rb = this.find(b)
    if (ra === rb) return
    // Keep the smaller key as root so the group key is stable.
    if (ra < rb) this.parent.set(rb, ra)
    else this.parent.set(ra, rb)
  }
}

/** Below this folded length a one-letter difference is usually another word
 *  ("bognár" / "bodnár", "tailor" / "sailor"). */
const TYPO_MIN_LENGTH = 7

/** Links occupation keys one typo apart ("foldmives" ~ "foldmuves"). Keys are
 *  bucketed by first letter and length, so a big tree stays fast. */
function linkTypos(keys: string[], uf: UnionFind): void {
  const buckets = new Map<string, string[]>()
  for (const k of keys) {
    const body = k.slice(2) // drop "f:"
    if (body.length < TYPO_MIN_LENGTH) continue
    const b = `${body[0]}|${body.length}`
    const list = buckets.get(b) ?? []
    list.push(k)
    buckets.set(b, list)
  }
  for (const [b, list] of buckets) {
    const [first, lenStr] = b.split('|')
    const len = Number(lenStr)
    // Compare within the same length and against length + 1 (insertions).
    const longer = buckets.get(`${first}|${len + 1}`) ?? []
    for (let i = 0; i < list.length; i++) {
      const a = list[i].slice(2)
      for (let j = i + 1; j < list.length; j++) if (withinOneEdit(a, list[j].slice(2))) uf.union(list[i], list[j])
      for (const l of longer) if (withinOneEdit(a, l.slice(2))) uf.union(list[i], l)
    }
  }
}

export interface GroupingInput {
  kind: ValueKind
  values: ValueCount[]
  /** UI language: the religion dictionary proposes its label in it. */
  lang: string
  /** Place standardization pointers: raw spelling → canonical spelling. */
  canonicalPlaces?: Map<string, string>
}

/** Groups of two or more spellings that probably mean the same value. */
export function groupValues({ kind, values, lang, canonicalPlaces }: GroupingInput): ValueGroup[] {
  const uf = new UnionFind()
  const keyOf = new Map<string, string>()
  const isName = kind === 'surname' || kind === 'givenName'
  for (const v of values) {
    // A one-letter name ("K.") is an initial, not a spelling worth unifying.
    if (isName && v.value.trim().length < 2) continue
    const k = valueKey(kind, v.value)
    if (k) keyOf.set(v.value, k)
  }

  if (kind === 'occupation') linkTypos([...new Set(keyOf.values())], uf)
  if (kind === 'place' && canonicalPlaces) {
    for (const [value, k] of keyOf) {
      const canon = canonicalPlaces.get(value)
      if (!canon || canon === value) continue
      const ck = placeKey(canon)
      if (ck) uf.union(k, ck)
    }
  }

  // Collect members per root.
  const members = new Map<string, { variants: ValueCount[]; keys: Set<string> }>()
  for (const v of values) {
    const k = keyOf.get(v.value)
    if (!k) continue
    const root = uf.find(k)
    const g = members.get(root) ?? { variants: [], keys: new Set<string>() }
    g.variants.push(v)
    g.keys.add(k)
    members.set(root, g)
  }

  const out: ValueGroup[] = []
  for (const g of members.values()) {
    if (g.variants.length < 2) continue
    const keys = [...g.keys].sort()
    const variants = [...g.variants].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
    const total = variants.reduce((s, v) => s + v.count, 0)

    const sameCase = new Set(variants.map((v) => caseFold(v.value))).size === 1
    const sameAccentless = new Set(variants.map((v) => norm(v.value))).size === 1
    const concept = kind === 'religion' && keys.length === 1 && keys[0].startsWith('rel:') ? keys[0].slice(4) : null
    let reason: ValueGroupReason
    if (keys.length > 1) reason = kind === 'place' ? 'gazetteer' : 'typo'
    else if (sameCase) reason = 'case'
    else if (sameAccentless) reason = 'accents'
    else if (concept) reason = 'dictionary'
    else if (kind === 'place') reason = 'country'
    else reason = 'spelling'

    const conceptLabel = concept ? religionLabel(concept as Parameters<typeof religionLabel>[0], lang) : null
    const best = [...variants].sort(
      (a, b) =>
        Number(isShouting(a.value)) - Number(isShouting(b.value)) ||
        b.count - a.count ||
        accentRank(b.value) - accentRank(a.value) ||
        a.value.localeCompare(b.value)
    )[0]

    out.push({
      kind,
      key: keys.join('+'),
      variants,
      total,
      suggested: conceptLabel ?? best.value,
      conceptLabel,
      confidence: reason === 'case' ? 'same' : 'similar',
      reason
    })
  }
  // The sure ones first (quick wins), possible typos last, otherwise by how
  // much of the tree a group touches.
  const rank = (g: ValueGroup): number => (g.confidence === 'same' ? 0 : g.reason === 'typo' ? 2 : 1)
  out.sort((a, b) => rank(a) - rank(b) || b.total - a.total || a.key.localeCompare(b.key))
  return out
}
