import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Users } from 'lucide-react'
import type { Person } from '@shared/types'
import { dateSortKey } from '@shared/dates'
import { AvatarStack } from '@/components/common/AvatarStack'
import { SearchField } from '@/components/layout/Page'
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog'
import { ListRow } from '@/components/ui/list-row'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import { norm } from '@/lib/nameMatch'
import { fullName, lifeYears, yearOf } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

/** The people — or the couples — behind a number. */
export interface ListOf {
  title: string
  ids: readonly string[]
  /** Whether `ids` are of people or of families. */
  of: 'people' | 'families'
}

interface Row {
  id: string
  people: Person[]
  detail: string
  sort: number
  text: string
}

/** Fewer than this need no search. */
const SEARCH_FROM = 12

/** Who a number stands for, oldest first. A click names the person, and the
 *  family where the list is of families. */
export function PeopleListDialog({
  list,
  onClose,
  onOpen
}: {
  list: ListOf | null
  onClose: () => void
  onOpen: (person: string, family?: string) => void
}): JSX.Element {
  return (
    <Dialog open={!!list} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[80vh] max-w-lg flex-col gap-3">
        {list && <List list={list} onOpen={onOpen} />}
      </DialogContent>
    </Dialog>
  )
}

function List({ list, onOpen }: { list: ListOf; onOpen: (person: string, family?: string) => void }): JSX.Element {
  const { t } = useTranslation()
  const byId = useAppStore((s) => s.peopleById)
  const families = useAppStore((s) => s.families)
  const [query, setQuery] = useState('')

  const rows = useMemo(() => {
    const known = (id: string | null): Person[] => (id ? [byId.get(id)].filter((p): p is Person => !!p) : [])
    const row = (id: string, people: Person[], when: string, where: string | null, date: string | null): Row => ({
      id,
      people,
      detail: [when, where].filter(Boolean).join(' · '),
      sort: dateSortKey(date),
      text: norm(`${people.map(fullName).join(' ')} ${where ?? ''}`)
    })
    const wanted = new Set(list.ids)
    const all =
      list.of === 'families'
        ? families
            .filter((f) => wanted.has(f.id))
            .map((f) =>
              row(f.id, [...known(f.husbandId), ...known(f.wifeId)], yearOf(f.marriageDate), f.marriagePlace, f.marriageDate)
            )
        : [...wanted].flatMap((id) =>
            known(id).map((p) => row(id, [p], lifeYears(p), p.birthPlace, p.birthDate ?? p.christeningDate))
          )
    return all.filter((r) => r.people.length).sort((a, b) => a.sort - b.sort || a.text.localeCompare(b.text))
  }, [list, byId, families])

  const found = useMemo(() => {
    const wanted = norm(query)
    return wanted ? rows.filter((r) => r.text.includes(wanted)) : rows
  }, [rows, query])
  const { limit, sentinelRef } = useGrowingLimit(found.length, found)

  return (
    <>
      <DialogHeader
        icon={Users}
        title={list.title}
        note={t(list.of === 'families' ? 'stats.countFamilies' : 'stats.nPeople', { count: rows.length })}
      />
      {rows.length >= SEARCH_FROM && <SearchField autoFocus value={query} onChange={setQuery} className="max-w-none" />}
      <div className="-mx-3 min-h-0 flex-1 overflow-y-auto px-1">
        {found.length === 0 && (
          <p className="py-6 text-center text-[13px] text-muted-foreground">{t('people.noMatch')}</p>
        )}
        {found.slice(0, limit).map((r) => (
          <ListRow
            key={r.id}
            onClick={() => onOpen(r.people[0].id, list.of === 'families' ? r.id : undefined)}
            className="min-h-11 px-2 py-1.5 focus-visible:ring-inset"
          >
            <AvatarStack people={r.people} size="h-8 w-8" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium leading-5">{r.people.map(fullName).join(' & ')}</span>
              {r.detail && <span className="block truncate text-xs leading-4 text-muted-foreground">{r.detail}</span>}
            </span>
          </ListRow>
        ))}
        {limit < found.length && <div ref={sentinelRef} className="h-12" />}
      </div>
    </>
  )
}
