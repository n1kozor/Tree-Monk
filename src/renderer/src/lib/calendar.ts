import type { Family, Person } from '@shared/types'
import { ageAt } from '@shared/dates'
import { monthNumber } from '@shared/months'

export type EventKind = 'birth' | 'death' | 'marriage'

export interface CalEvent {
  kind: EventKind
  day: number // 1..31, or 0 when the day is unknown
  year: number | null
  /** Person to open when clicked (for a marriage: one of the spouses). */
  personId: string
  primary: Person
  /** The other spouse, for marriages. */
  partner?: Person
  /** Age at death, when both years are known. */
  ageAtDeath?: number | null
}

interface Parts {
  y: number | null
  mo: number | null
  d: number | null
}

/**
 * Pull Y/M/D out of a genealogy date. Handles ISO-ish ("1923-05-17", "1923.05",
 * "1923"), day-first numeric ("17.05.1923") AND textual month names in HU/EN/DE/FR
 * ("1913. február 24", "24 February 1913", "12 janvier 1850"). Any part may be missing.
 */
export function parts(date: string | null | undefined): Parts {
  const s = (date ?? '').toString().trim().toLowerCase()
  if (!s) return { y: null, mo: null, d: null }

  let mo: number | null = null
  for (const tok of s.split(/[^\p{L}]+/u)) {
    const month = monthNumber(tok)
    if (month !== null) {
      mo = month
      break
    }
  }

  const nums = (s.match(/\d+/g) ?? []).map((x) => ({ v: Number(x), len: x.length }))
  const yEntry = nums.find((n) => n.len === 4)
  const y = yEntry ? yEntry.v : null
  const small = nums.filter((n) => n.len <= 2)
  let d: number | null = null

  if (mo != null) {
    // Textual month → the day is the first plausible 1..31 number.
    const dd = small.find((n) => n.v >= 1 && n.v <= 31)
    if (dd) d = dd.v
  } else if (y != null) {
    const iso = /^\d{4}[.\-/](\d{1,2})(?:[.\-/](\d{1,2}))?/.exec(s)
    if (iso) {
      const a = Number(iso[1])
      const b = iso[2] ? Number(iso[2]) : null
      if (a >= 1 && a <= 12) {
        mo = a
        if (b != null && b >= 1 && b <= 31) d = b
      }
    } else {
      const df = /^(\d{1,2})[.\-/](\d{1,2})[.\-/]\d{4}/.exec(s) // day-first numeric
      if (df) {
        const dd = Number(df[1])
        const mm = Number(df[2])
        if (mm >= 1 && mm <= 12) {
          mo = mm
          if (dd >= 1 && dd <= 31) d = dd
        }
      }
    }
  }

  return { y, mo, d }
}

export interface BuildOpts {
  month: number // 1..12
  people: Person[]
  families: Family[]
  peopleById: Map<string, Person>
  /** null = everyone; otherwise restrict to these person-ids (e.g. ancestors). */
  scopeIds: Set<string> | null
  kinds: Record<EventKind, boolean>
}

export interface MonthEvents {
  byDay: Map<number, CalEvent[]>
  /** In this month, but nobody knows on which day. */
  undated: CalEvent[]
  total: number
}

/** All birth/death/marriage anniversaries that fall in `month` (any year), indexed by day. */
export function buildMonthEvents(o: BuildOpts): MonthEvents {
  const byDay = new Map<number, CalEvent[]>()
  const undated: CalEvent[] = []
  let total = 0
  const inScope = (id: string | null | undefined): boolean => !o.scopeIds || (!!id && o.scopeIds.has(id))
  const add = (day: number | null, ev: CalEvent): void => {
    total++
    if (day == null) {
      undated.push(ev)
      return
    }
    const arr = byDay.get(day)
    if (arr) arr.push(ev)
    else byDay.set(day, [ev])
  }

  for (const p of o.people) {
    if (!inScope(p.id)) continue
    if (o.kinds.birth) {
      const b = parts(p.birthDate)
      if (b.mo === o.month) add(b.d, { kind: 'birth', day: b.d ?? 0, year: b.y, personId: p.id, primary: p })
    }
    if (o.kinds.death) {
      const d = parts(p.deathDate)
      if (d.mo === o.month) {
        const ageAtDeath = ageAt(p.birthDate, p.deathDate)
        add(d.d, { kind: 'death', day: d.d ?? 0, year: d.y, personId: p.id, primary: p, ageAtDeath })
      }
    }
  }

  if (o.kinds.marriage) {
    for (const f of o.families) {
      const m = parts(f.marriageDate)
      if (m.mo !== o.month) continue
      const h = f.husbandId ? o.peopleById.get(f.husbandId) : undefined
      const w = f.wifeId ? o.peopleById.get(f.wifeId) : undefined
      if (!h && !w) continue
      if (!inScope(f.husbandId) && !inScope(f.wifeId)) continue
      const primary = (h ?? w) as Person
      const partner = h && w ? (primary === h ? w : h) : undefined
      add(m.d, { kind: 'marriage', day: m.d ?? 0, year: m.y, personId: primary.id, primary, partner })
    }
  }

  const order: Record<EventKind, number> = { birth: 0, marriage: 1, death: 2 }
  for (const arr of [...byDay.values(), undated]) {
    arr.sort((a, b) => order[a.kind] - order[b.kind] || (a.year ?? 9999) - (b.year ?? 9999))
  }
  return { byDay, undated, total }
}
