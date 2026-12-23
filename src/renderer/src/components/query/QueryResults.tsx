import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Person } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { RowButton, TableCard, Td, Th } from '@/components/ui/table'
import { useDateFormat } from '@/hooks/useDateFormat'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import { sortPeople, type PeopleSort } from '@/lib/peopleFilter'
import { fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

/** Who was found. */
export function QueryResults({ people }: { people: Person[] }): JSX.Element {
  const { t, i18n } = useTranslation()
  const selectPerson = useAppStore((s) => s.selectPerson)
  const occupations = useAppStore((s) => s.occupations)
  const [sort, setSort] = useState<PeopleSort>('name')

  const rows = useMemo(() => sortPeople(people, sort, i18n.language), [people, sort, i18n.language])
  const work = useMemo(() => {
    const titles = new Map<string, string[]>()
    for (const { personId, title } of occupations)
      if (title) titles.set(personId, [...(titles.get(personId) ?? []), title])
    return titles
  }, [occupations])
  const { limit, sentinelRef, scrollerRef } = useGrowingLimit(rows.length, sort)

  return (
    <TableCard scrollerRef={scrollerRef} after={limit < rows.length && <div ref={sentinelRef} className="h-16" />}>
      <thead>
        <tr>
          <Th sorted={sort === 'name' && 'up'} onSort={() => setSort('name')}>
            {t('person.name')}
          </Th>
          <Th
            sorted={sort === 'birthAsc' ? 'up' : sort === 'birthDesc' && 'down'}
            onSort={() => setSort(sort === 'birthAsc' ? 'birthDesc' : 'birthAsc')}
          >
            {t('person.birth')}
          </Th>
          <Th>{t('person.death')}</Th>
          <Th>{t('query.fields.occupation')}</Th>
        </tr>
      </thead>
      <tbody>
        {rows.slice(0, limit).map((p) => (
          <RowButton key={p.id} onOpen={() => selectPerson(p.id)}>
            <Td>
              <span className="flex items-center gap-2.5">
                <PersonAvatar personId={p.id} name={fullName(p)} sex={p.sex} className="h-8 w-8 shrink-0" />
                <span className="font-medium">{fullName(p)}</span>
              </span>
            </Td>
            <Td>
              <Event date={p.birthDate} place={p.birthPlace} />
            </Td>
            <Td>
              <Event date={p.deathDate} place={p.deathPlace} />
            </Td>
            <Td className="max-w-64 truncate text-muted-foreground">{work.get(p.id)?.join(', ')}</Td>
          </RowButton>
        ))}
      </tbody>
    </TableCard>
  )
}

function Event({ date, place }: { date: string | null; place: string | null }): JSX.Element {
  const formatDate = useDateFormat()
  return (
    <span className="block max-w-72 leading-5">
      {date && <span className="block whitespace-nowrap">{formatDate(date)}</span>}
      {place && <span className="block truncate text-xs text-muted-foreground">{place}</span>}
    </span>
  )
}
