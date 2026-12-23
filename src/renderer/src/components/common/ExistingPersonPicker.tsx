import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Heart, MapPin, Search, Users } from 'lucide-react'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { Input } from '@/components/ui/input'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import { norm } from '@/lib/nameMatch'
import { aliasMap, personScore } from '@/lib/personSearch'
import { cn, fullName, lifeYears } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import type { Family, Person } from '@shared/types'

let sorted: { of: Person[]; language: string; people: Person[] } | undefined
/** Everybody by name — sorted once per list, since every picker opens with it. */
function peopleByName(of: Person[], language: string): Person[] {
  if (sorted?.of !== of || sorted.language !== language) {
    const { compare } = new Intl.Collator(language)
    const names = new Map(of.map((p) => [p.id, fullName(p)]))
    sorted = { of, language, people: [...of].sort((a, b) => compare(names.get(a.id)!, names.get(b.id)!)) }
  }
  return sorted.people
}

/**
 * Everybody in the tree, to choose one from. The search is that of the People
 * page: accents, synonyms and spelling drift, aliases, either order of the names,
 * "quoted" for the exact spelling; the best match comes first, and those merely
 * born in a place of that name last.
 */
export function ExistingPersonPicker({
  onPick,
  value,
  excludeIds,
  autoFocus = true,
  placeholder,
  className,
  'data-testid': testId = 'person-picker'
}: {
  onPick: (person: Person) => void
  /** Who is chosen now. */
  value?: string
  excludeIds?: Set<string>
  autoFocus?: boolean
  placeholder?: string
  /** Of the list, for its height. */
  className?: string
  /** What the test ids of its parts begin with. */
  'data-testid'?: string
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const people = useAppStore((s) => s.people)
  const byId = useAppStore((s) => s.peopleById)
  const families = useAppStore((s) => s.families)
  const aliases = useAppStore((s) => s.aliases)
  const [q, setQ] = useState('')
  /** Whoever was chosen at the start is easy to find: they stand first. */
  const [first] = useState(value)

  const otherNames = useMemo(() => aliasMap(aliases), [aliases])
  const { bornInto, unionOf } = useMemo(() => {
    const bornInto = new Map<string, Family>()
    const unionOf = new Map<string, Family>()
    for (const f of families) {
      for (const id of f.childIds) if (!bornInto.has(id)) bornInto.set(id, f)
      for (const id of [f.husbandId, f.wifeId]) if (id && !unionOf.has(id)) unionOf.set(id, f)
    }
    return { bornInto, unionOf }
  }, [families])

  const found = useMemo(() => {
    const query = q.trim()
    const place = norm(query)
    const score = (p: Person): number =>
      personScore(p, otherNames.get(p.id) ?? [], query) || (place && norm(p.birthPlace ?? '').includes(place) ? 0.1 : 0)
    let list = peopleByName(people, i18n.language)
    if (query) {
      list = list
        .map((person) => ({ person, score: score(person) }))
        .filter((hit) => hit.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((hit) => hit.person)
    } else if (first) {
      const chosen = byId.get(first)
      if (chosen) list = [chosen, ...list.filter((p) => p !== chosen)]
    }
    return excludeIds ? list.filter((p) => !excludeIds.has(p.id)) : list
  }, [people, byId, q, first, excludeIds, otherNames, i18n.language])

  const { limit, sentinelRef, scrollerRef } = useGrowingLimit(found.length, q, 60)

  const nameOf = (id?: string | null): string => {
    const person = id ? byId.get(id) : undefined
    return person ? fullName(person) : ''
  }
  /** What tells two people of the same name apart. */
  const details = (p: Person): { icon: ReactNode; text: string }[] => {
    const birth = bornInto.get(p.id)
    const union = unionOf.get(p.id)
    return [
      { icon: <MapPin />, text: p.birthPlace ?? '' },
      { icon: <Users />, text: [nameOf(birth?.husbandId), nameOf(birth?.wifeId)].filter(Boolean).join(', ') },
      { icon: <Heart />, text: nameOf(union?.husbandId === p.id ? union.wifeId : union?.husbandId) }
    ].filter((d) => d.text)
  }

  /** The arrow keys walk from the search field down the list, and back. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement && q.trim() && found[0]) {
      e.preventDefault()
      onPick(found[0])
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const stops = [...e.currentTarget.querySelectorAll<HTMLElement>('input, button')]
    const next = stops[stops.indexOf(e.target as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)]
    e.preventDefault()
    next?.focus()
  }

  return (
    <div className="flex min-h-0 flex-col gap-2" onKeyDown={onKeyDown}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder ?? t('picker.searchPlaceholder')}
          data-testid={`${testId}-search`}
          className="pl-9"
        />
      </div>
      <div
        ref={scrollerRef}
        data-testid="existing-person-list"
        className={cn('max-h-72 min-h-0 overflow-y-auto', className)}
      >
        {found.length === 0 && (
          <p className="px-2 py-6 text-center text-[13px] text-muted-foreground" data-testid={`${testId}-no-results`}>
            {t('picker.noResults')}
          </p>
        )}
        {found.slice(0, limit).map((p) => {
          const chosen = p.id === value
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={chosen}
              onClick={() => onPick(p)}
              data-testid={`${testId}-person-${p.id}`}
              className={cn(
                'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:bg-accent',
                chosen && 'tm-chosen hover:bg-primary/20'
              )}
            >
              <PersonAvatar personId={p.id} name={fullName(p)} sex={p.sex} className="h-8 w-8" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className="min-w-0 truncate text-sm font-medium leading-5">{fullName(p)}</span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{lifeYears(p)}</span>
                </span>
                <span className="flex min-w-0 items-center gap-2.5 text-xs leading-4 text-muted-foreground">
                  {details(p).map(({ icon, text }, i) => (
                    <span
                      key={i}
                      className="flex min-w-0 items-center gap-1 first:max-w-[45%] first:shrink-0 [&>svg]:h-3 [&>svg]:w-3 [&>svg]:shrink-0"
                    >
                      {icon}
                      <span className="truncate">{text}</span>
                    </span>
                  ))}
                </span>
              </span>
              {chosen && <Check className="h-4 w-4 shrink-0" />}
            </button>
          )
        })}
        {limit < found.length && <div ref={sentinelRef} className="h-10" />}
      </div>
    </div>
  )
}
