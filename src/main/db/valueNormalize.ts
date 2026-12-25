import { randomUUID } from 'crypto'
import { getDb } from './connection'
import { DismissedIssues, Places } from './repo'
import { groupValues } from '@shared/valueGrouping'
import type {
  ValueCount,
  ValueField,
  ValueGroup,
  ValueKind,
  ValueMergeRecord,
  ValueMergeResult,
  ValueUndoResult,
  ValueUsage
} from '@shared/types'

/**
 * Data cleanup: unify the spellings of one free-text field across the tree
 * ("r.k.", "Róm. kat.", "Roman Catholic" → "Római katolikus").
 *
 * Safety rules, because this rewrites many records at once:
 *  - nothing happens without an explicit request naming every spelling that
 *    changes and the exact final spelling;
 *  - a value is matched by its exact (trimmed) text, never by similarity;
 *  - every batch is stored with each field's previous value, and undoing it
 *    restores only the fields that still hold the merged spelling, so an edit
 *    made since is never overwritten.
 */

interface Location {
  table: 'people' | 'occupations' | 'families' | 'events'
  col: string
  field: ValueField
}

/** Every column a kind's value lives in. Table/column names are constants
 *  (never user input), so interpolating them into SQL is safe. */
const LOCATIONS: Record<ValueKind, Location[]> = {
  surname: [{ table: 'people', col: 'surname', field: 'surname' }],
  givenName: [{ table: 'people', col: 'given_name', field: 'givenName' }],
  religion: [{ table: 'people', col: 'religion', field: 'religion' }],
  occupation: [
    { table: 'people', col: 'occupation', field: 'occupation' },
    { table: 'occupations', col: 'title', field: 'occupationList' }
  ],
  place: [
    { table: 'people', col: 'birth_place', field: 'birthPlace' },
    { table: 'people', col: 'christening_place', field: 'christeningPlace' },
    { table: 'people', col: 'death_place', field: 'deathPlace' },
    { table: 'people', col: 'burial_place', field: 'burialPlace' },
    { table: 'families', col: 'marriage_place', field: 'marriagePlace' },
    { table: 'events', col: 'place', field: 'eventPlace' }
  ]
}

export const VALUE_KINDS: ValueKind[] = ['surname', 'givenName', 'religion', 'occupation', 'place']

const isKind = (k: unknown): k is ValueKind => typeof k === 'string' && (VALUE_KINDS as string[]).includes(k)

/** Only (table, column) pairs listed above may ever be written. */
const ALLOWED = new Set(Object.values(LOCATIONS).flatMap((ls) => ls.map((l) => `${l.table}.${l.col}`)))

/** SQLite's bound-parameter limit is generous, but stay well below it. */
const CHUNK = 400
function chunks<T>(xs: T[], n = CHUNK): T[][] {
  const out: T[][] = []
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n))
  return out
}
const ph = (n: number): string => Array.from({ length: n }, () => '?').join(',')

/** Every distinct (trimmed) value of a kind, with how many fields hold it. */
export function listValues(kind: ValueKind): ValueCount[] {
  if (!isKind(kind)) return []
  const db = getDb()
  const counts = new Map<string, number>()
  for (const l of LOCATIONS[kind]) {
    const rows = db
      .prepare(
        `SELECT TRIM(${l.col}) AS v, COUNT(*) AS n FROM ${l.table}
         WHERE ${l.col} IS NOT NULL AND TRIM(${l.col}) <> '' GROUP BY TRIM(${l.col})`
      )
      .all() as { v: string; n: number }[]
    for (const r of rows) counts.set(r.v, (counts.get(r.v) ?? 0) + r.n)
  }
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
}

/** Hide key. Name kinds keep the older scan's format, so groups hidden there
 *  stay hidden here. */
export function valueDismissKey(kind: ValueKind, key: string): string {
  if (kind === 'surname') return `namevar|surname|${key}`
  if (kind === 'givenName') return `namevar|given|${key}`
  return `valvar|${kind}|${key}`
}

/** raw spelling → canonical spelling, from the place standardization. */
function canonicalPlaces(): Map<string, string> {
  const m = new Map<string, string>()
  for (const p of Places.list()) if (p.canonical && p.canonical !== p.name) m.set(p.name, p.canonical)
  return m
}

function allGroups(kind: ValueKind, lang: string): ValueGroup[] {
  return groupValues({
    kind,
    values: listValues(kind),
    lang,
    canonicalPlaces: kind === 'place' ? canonicalPlaces() : undefined
  })
}

const skipPrefix = (kind: ValueKind): string => `skipvar|${kind}|`

/** What was skipped: how often each spelling was there at the time. */
function skippedValues(kind: ValueKind): { key: string; counts: Record<string, number> }[] {
  const prefix = skipPrefix(kind)
  return DismissedIssues.list()
    .filter((key) => key.startsWith(prefix))
    .map((key) => ({ key, counts: JSON.parse(key.slice(prefix.length)) as Record<string, number> }))
}

const isSkipped = (variants: readonly ValueCount[], counts: Record<string, number>): boolean =>
  variants.every(({ value, count }) => count <= (counts[value] ?? 0))

/** Suggested groups of one kind, minus the ones the user hid. Those that were skipped are
 *  marked, for as long as none of their spellings is used once more. */
export function valueSuggestions(kind: ValueKind, lang: string): ValueGroup[] {
  if (!isKind(kind)) return []
  const hidden = DismissedIssues.all()
  const skipped = skippedValues(kind)
  return allGroups(kind, lang)
    .filter((g) => !hidden.has(valueDismissKey(kind, g.key)))
    .map((g) => (skipped.some(({ counts }) => isSkipped(g.variants, counts)) ? { ...g, skipped: true } : g))
}

/** These spellings are fine as they are now. */
export function skipValues(kind: ValueKind, values: string[]): void {
  if (!isKind(kind)) return
  const variants = listValues(kind).filter(({ value }) => values.includes(value))
  if (!variants.length) return
  const counts = Object.fromEntries(variants.map(({ value, count }) => [value, count]))
  // What was skipped earlier and is part of this needs no entry of its own any more.
  for (const old of skippedValues(kind)) {
    if (Object.keys(old.counts).every((value) => value in counts)) DismissedIssues.remove(old.key)
  }
  DismissedIssues.add(skipPrefix(kind) + JSON.stringify(counts))
}

/** Asks again about everything of this kind that was skipped. */
export function unskipValues(kind: ValueKind): void {
  if (!isKind(kind)) return
  for (const { key } of skippedValues(kind)) DismissedIssues.remove(key)
}

/** Suggestion counts for every kind (overview badges). */
export function valueSummary(lang: string): Record<ValueKind, number> {
  const out = {} as Record<ValueKind, number>
  for (const k of VALUE_KINDS) out[k] = valueSuggestions(k, lang).filter((g) => !g.skipped).length
  return out
}

/** Hide a suggestion ("these are not the same"). Restorable from Hidden. */
export function dismissValueGroup(kind: ValueKind, key: string): void {
  if (!isKind(kind) || !key) return
  DismissedIssues.add(valueDismissKey(kind, key))
}

/** Hidden suggestions of every kind, with their current spellings. */
export function dismissedValueGroups(): { key: string; kind: ValueKind; variants: string[] }[] {
  const cache = new Map<ValueKind, Map<string, ValueGroup>>()
  const groupsOf = (kind: ValueKind): Map<string, ValueGroup> => {
    let m = cache.get(kind)
    if (!m) {
      m = new Map(allGroups(kind, 'en').map((g) => [g.key, g]))
      cache.set(kind, m)
    }
    return m
  }
  const out: { key: string; kind: ValueKind; variants: string[] }[] = []
  for (const key of DismissedIssues.list()) {
    let kind: ValueKind | null = null
    let groupKey = ''
    const nm = /^namevar\|(surname|given)\|(.+)$/.exec(key)
    const vm = /^valvar\|([a-zA-Z]+)\|(.+)$/.exec(key)
    if (nm) {
      kind = nm[1] === 'surname' ? 'surname' : 'givenName'
      groupKey = nm[2]
    } else if (vm && isKind(vm[1])) {
      kind = vm[1]
      groupKey = vm[2]
    }
    if (!kind) continue
    const g = groupsOf(kind).get(groupKey)
    out.push({ key, kind, variants: g ? g.variants.map((v) => v.value) : [groupKey] })
  }
  return out
}

/** Which people hold these values, and in which field (merge preview). */
export function valueUsage(kind: ValueKind, values: string[], limit = 1000): ValueUsage[] {
  if (!isKind(kind)) return []
  const wanted = [...new Set(values.map((v) => v.trim()).filter(Boolean))]
  if (!wanted.length) return []
  const db = getDb()
  const out: ValueUsage[] = []
  const spousesOf = db.prepare('SELECT husband_id AS h, wife_id AS w FROM families WHERE id = ?')
  const push = (personId: string | null | undefined, value: string, field: ValueField): boolean => {
    if (personId) out.push({ personId, value, field })
    return out.length >= limit
  }
  for (const l of LOCATIONS[kind]) {
    for (const part of chunks(wanted)) {
      const where = `TRIM(${l.col}) IN (${ph(part.length)})`
      if (l.table === 'people') {
        for (const r of db.prepare(`SELECT id, TRIM(${l.col}) AS v FROM people WHERE ${where}`).all(...part) as {
          id: string
          v: string
        }[])
          if (push(r.id, r.v, l.field)) return out
      } else if (l.table === 'occupations') {
        for (const r of db.prepare(`SELECT person_id AS p, TRIM(title) AS v FROM occupations WHERE ${where}`).all(...part) as {
          p: string
          v: string
        }[])
          if (push(r.p, r.v, l.field)) return out
      } else if (l.table === 'families') {
        for (const r of db
          .prepare(`SELECT husband_id AS h, wife_id AS w, TRIM(marriage_place) AS v FROM families WHERE ${where}`)
          .all(...part) as { h: string | null; w: string | null; v: string }[]) {
          if (push(r.h, r.v, l.field) || push(r.w, r.v, l.field)) return out
        }
      } else {
        for (const r of db
          .prepare(`SELECT owner_type AS t, owner_id AS o, TRIM(place) AS v FROM events WHERE ${where}`)
          .all(...part) as { t: string; o: string; v: string }[]) {
          if (r.t === 'family') {
            const f = spousesOf.get(r.o) as { h: string | null; w: string | null } | undefined
            if (push(f?.h, r.v, l.field) || push(f?.w, r.v, l.field)) return out
          } else if (push(r.o, r.v, l.field)) return out
        }
      }
    }
  }
  return out
}

interface Change {
  /** table */
  t: Location['table']
  id: string
  /** column */
  c: string
  /** value before the merge (exact, untrimmed) */
  b: string | null
}

/**
 * Rewrite every field of `kind` whose trimmed text is one of `from` to `to`, as
 * ONE undoable batch. Returns the history id and how many fields changed.
 */
export function mergeValues(kind: ValueKind, from: string[], to: string): ValueMergeResult {
  if (!isKind(kind)) throw new Error('unknown value kind')
  const target = (to ?? '').trim()
  if (!target) throw new Error('empty target')
  const sources = [...new Set((from ?? []).map((v) => (v ?? '').trim()).filter((v) => v && v !== target))]
  if (!sources.length) return { id: null, changed: 0 }

  const db = getDb()
  const ts = new Date().toISOString()
  const changes: Change[] = []
  const id = randomUUID()

  db.transaction(() => {
    for (const l of LOCATIONS[kind]) {
      const update =
        l.table === 'people'
          ? db.prepare(`UPDATE people SET ${l.col} = ?, updated_at = ? WHERE id = ?`)
          : db.prepare(`UPDATE ${l.table} SET ${l.col} = ? WHERE id = ?`)
      for (const part of chunks(sources)) {
        const rows = db
          .prepare(`SELECT id, ${l.col} AS v FROM ${l.table} WHERE TRIM(${l.col}) IN (${ph(part.length)})`)
          .all(...part) as { id: string; v: string | null }[]
        for (const r of rows) {
          if (r.v === target) continue
          changes.push({ t: l.table, id: r.id, c: l.col, b: r.v })
          if (l.table === 'people') update.run(target, ts, r.id)
          else update.run(target, r.id)
        }
      }
    }

    // Places: the map finds a pin by the exact place text. If the old spelling
    // was geocoded and the new one is not, hand the coordinates over.
    if (kind === 'place') {
      const known = Places.get(target)
      if (!known) {
        for (const s of sources) {
          const g = Places.get(s)
          if (g && Number.isFinite(g.lat) && Number.isFinite(g.lon)) {
            Places.upsert(target, g.lat, g.lon)
            break
          }
        }
      }
    }

    if (changes.length) {
      db.prepare(
        `INSERT INTO value_merges (id, created_at, kind, target, sources, changes, changed, undone)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
      ).run(id, ts, kind, target, JSON.stringify(sources), JSON.stringify(changes), changes.length)
    }
  })()

  return { id: changes.length ? id : null, changed: changes.length }
}

/**
 * Undo one batch. A field goes back to its old spelling only if it still holds
 * the merged one; anything edited since is left alone (and counted as skipped).
 */
export function undoValueMerge(id: string): ValueUndoResult {
  const db = getDb()
  const row = db.prepare('SELECT target, changes, undone FROM value_merges WHERE id = ?').get(id) as
    | { target: string; changes: string; undone: number }
    | undefined
  if (!row || row.undone) return { restored: 0, skipped: 0 }
  let changes: Change[] = []
  try {
    changes = JSON.parse(row.changes) as Change[]
  } catch {
    changes = []
  }
  const ts = new Date().toISOString()
  let restored = 0
  let skipped = 0
  db.transaction(() => {
    for (const c of changes) {
      if (!ALLOWED.has(`${c.t}.${c.c}`)) {
        skipped++
        continue
      }
      const res =
        c.t === 'people'
          ? db.prepare(`UPDATE people SET ${c.c} = ?, updated_at = ? WHERE id = ? AND ${c.c} = ?`).run(c.b, ts, c.id, row.target)
          : db.prepare(`UPDATE ${c.t} SET ${c.c} = ? WHERE id = ? AND ${c.c} = ?`).run(c.b, c.id, row.target)
      if (res.changes) restored++
      else skipped++
    }
    db.prepare('UPDATE value_merges SET undone = 1 WHERE id = ?').run(id)
  })()
  return { restored, skipped }
}

/** Past unifications, newest first. */
export function valueMergeHistory(limit = 100): ValueMergeRecord[] {
  const rows = getDb()
    .prepare(
      `SELECT id, created_at, kind, target, sources, changed, undone FROM value_merges
       ORDER BY created_at DESC LIMIT ?`
    )
    .all(limit) as {
    id: string
    created_at: string
    kind: string
    target: string
    sources: string
    changed: number
    undone: number
  }[]
  return rows
    .filter((r) => isKind(r.kind))
    .map((r) => {
      let sources: string[] = []
      try {
        sources = JSON.parse(r.sources) as string[]
      } catch {
        sources = []
      }
      return {
        id: r.id,
        createdAt: r.created_at,
        kind: r.kind as ValueKind,
        target: r.target,
        sources,
        changed: r.changed,
        undone: !!r.undone
      }
    })
}
