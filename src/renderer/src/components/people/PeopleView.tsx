import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDownUp, MapPin, Plus, Users } from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'
import {
  FilterChips,
  FilterPopover,
  FilterSection,
  toggled,
  YearRange,
  type FilterChip
} from '@/components/common/filters'
import { ScopePicker, useScopedPeople } from '@/components/common/ScopePicker'
import { SuggestInput } from '@/components/common/SuggestInput'
import { Page, PageBody, PageHeader, PageToolbar, SearchField } from '@/components/layout/Page'
import { PersonCard } from '@/components/people/PersonCard'
import { Button } from '@/components/ui/button'
import { Check } from '@/components/ui/check'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import type { DashboardScope } from '@/lib/dashboardScope'
import {
  filterPeople,
  MISSING_FACTS,
  NO_FILTER,
  searchPeople,
  sortPeople,
  type PeopleFilter,
  type PeopleSort
} from '@/lib/peopleFilter'
import { aliasMap } from '@/lib/personSearch'
import { formatNumber } from '@/lib/utils'
import { useShownTree } from '@/hooks/useShownTree'
import { useAppStore } from '@/store/useAppStore'
import { useSettings } from '@/store/useSettings'

export function PeopleView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const total = useShownTree().people.length
  const families = useAppStore((s) => s.families)
  const aliases = useAppStore((s) => s.aliases)
  const selectPerson = useAppStore((s) => s.selectPerson)
  const refreshPeople = useAppStore((s) => s.refreshPeople)
  const verificationMarks = useSettings((s) => s.verificationMarks)

  const [scope, setScope] = useState<DashboardScope>('all')
  const [spouses, setSpouses] = useState(false)
  const { people } = useScopedPeople(scope, spouses)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(NO_FILTER)
  const [sort, setSort] = useState<PeopleSort>('name')
  const change = (part: Partial<PeopleFilter>): void => setFilter((f) => ({ ...f, ...part }))

  const hasParents = useMemo(() => new Set(families.flatMap((f) => f.childIds)), [families])
  const aliasNames = useMemo(() => aliasMap(aliases), [aliases])
  const found = useMemo(() => {
    const matching = filterPeople(people, filter, hasParents)
    return query.trim() ? searchPeople(matching, query, aliasNames) : sortPeople(matching, sort, i18n.language)
  }, [people, filter, hasParents, query, aliasNames, sort, i18n.language])

  const asked = JSON.stringify([scope, spouses, filter, query, sort])
  const { limit, sentinelRef, scrollerRef } = useGrowingLimit(found.length, asked)

  const chips: FilterChip[] = [
    ...(filter.from || filter.to
      ? [
          {
            key: 'born',
            label: `${t('person.birth')}: ${filter.from || '…'}–${filter.to || '…'}`,
            onRemove: () => change({ from: '', to: '' })
          }
        ]
      : []),
    ...(filter.place.trim()
      ? [{ key: 'place', label: `${t('person.place')}: ${filter.place.trim()}`, onRemove: () => change({ place: '' }) }]
      : []),
    ...(filter.verified
      ? [
          {
            key: 'verified',
            label: t(filter.verified === 'yes' ? 'person.verifiedOn' : 'people.notVerified'),
            onRemove: () => change({ verified: '' })
          }
        ]
      : []),
    ...filter.missing.map((fact) => ({
      key: fact,
      label: `${t('people.missingLabel')}: ${t(`people.missing.${fact}`)}`,
      onRemove: () => change({ missing: toggled(filter.missing, fact, false) })
    }))
  ]
  // The sex stands in the toolbar for all to see; it is not one of these.
  const clearChips = (): void => setFilter((f) => ({ ...NO_FILTER, sex: f.sex }))
  const showEveryone = (): void => {
    setQuery('')
    setFilter(NO_FILTER)
    setScope('all')
  }

  const add = async (): Promise<void> => {
    const created = await window.api.people.create({ givenName: '', surname: '' })
    await refreshPeople()
    selectPerson(created.id)
  }
  const addButton = (
    <Button onClick={add} data-testid="people-add">
      <Plus />
      {t('people.new')}
    </Button>
  )

  return (
    <Page>
      <PageHeader
        view="people"
        subtitle={
          found.length === total
            ? t('stats.nPeople', { count: total })
            : t('people.foundOf', { found: formatNumber(found.length), count: total })
        }
        actions={addButton}
      />
      <PageToolbar>
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchField value={query} onChange={setQuery} className="min-w-44 max-w-xs flex-1" />
          <ScopePicker value={scope} onChange={setScope} spouses={spouses} onSpousesChange={setSpouses} />
          <Segmented
            aria-label={t('person.sex')}
            value={filter.sex}
            onChange={(sex) => change({ sex })}
            options={[
              { value: '', label: t('people.anySex') },
              { value: 'M', label: t('person.male') },
              { value: 'F', label: t('person.female') }
            ]}
          />
          <FilterPopover count={chips.length} onClear={clearChips}>
            <FilterSection title={t('person.birth')}>
              <YearRange
                from={filter.from}
                to={filter.to}
                onChange={change}
                fromLabel={t('people.bornFrom')}
                toLabel={t('people.bornTo')}
              />
            </FilterSection>
            <FilterSection title={t('person.place')}>
              <SuggestInput
                from="place"
                icon={MapPin}
                value={filter.place}
                onValueChange={(place) => change({ place })}
                aria-label={t('person.place')}
              />
            </FilterSection>
            {verificationMarks && (
              <FilterSection title={t('person.verifiedOn')}>
                <Segmented
                  fill
                  size="sm"
                  aria-label={t('person.verifiedOn')}
                  value={filter.verified}
                  onChange={(verified) => change({ verified })}
                  options={[
                    { value: '', label: t('people.anySex') },
                    { value: 'yes', label: t('person.verifiedOn') },
                    { value: 'no', label: t('people.notVerified') }
                  ]}
                />
              </FilterSection>
            )}
            <FilterSection title={t('people.missingLabel')}>
              {MISSING_FACTS.map((fact) => (
                <Check
                  key={fact}
                  label={t(`people.missing.${fact}`)}
                  checked={filter.missing.includes(fact)}
                  onChange={(on) => change({ missing: toggled(filter.missing, fact, on) })}
                />
              ))}
            </FilterSection>
          </FilterPopover>
          <Select
            align="end"
            className="ml-auto"
            icon={<ArrowDownUp />}
            label={t('people.sortLabel')}
            value={sort}
            onChange={setSort}
            options={[
              { value: 'name', label: t('people.sortName') },
              { value: 'birthAsc', label: t('people.sortBirthAsc') },
              { value: 'birthDesc', label: t('people.sortBirthDesc') }
            ]}
          />
        </div>
        <FilterChips chips={chips} onClear={clearChips} />
      </PageToolbar>

      {found.length === 0 ? (
        <EmptyState icon={Users} title={t(total === 0 ? 'people.none' : 'people.noMatch')}>
          {total === 0 ? (
            addButton
          ) : (
            <Button variant="outline" onClick={showEveryone}>
              {t('people.clear')}
            </Button>
          )}
        </EmptyState>
      ) : (
        <PageBody ref={scrollerRef}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
            {found.slice(0, limit).map((p) => (
              <PersonCard key={p.id} person={p} onOpen={selectPerson} />
            ))}
          </div>
          {limit < found.length && <div ref={sentinelRef} className="h-16" />}
        </PageBody>
      )}
    </Page>
  )
}
