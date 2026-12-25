import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDownUp, BarChart3, GanttChart, HeartHandshake, LayoutGrid, MapPin, Table2, type LucideIcon } from 'lucide-react'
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
import { Page, PageHeader, PageToolbar, SearchField } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { Check } from '@/components/ui/check'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { useEscape } from '@/hooks/useEscape'
import { useFamilyEvents } from '@/hooks/useFamilyEvents'
import type { DashboardScope } from '@/lib/dashboardScope'
import {
  FAMILY_SORTS,
  FAMILY_TRAITS,
  filterFamilies,
  NO_FAMILY_FILTER,
  searchFamilies,
  sortFamilies,
  type FamilyFilter,
  type FamilySort
} from '@/lib/familyFilter'
import { buildFamilyRows, sharedAncestry } from '@/lib/familyStats'
import { aliasMap } from '@/lib/personSearch'
import { formatNumber } from '@/lib/utils'
import { useShownTree } from '@/hooks/useShownTree'
import { useAppStore } from '@/store/useAppStore'
import { FamilyCards } from './FamilyCards'
import { FamilyDetail } from './FamilyDetail'
import { FamilyInsights } from './FamilyInsights'
import { FamilyTable } from './FamilyTable'
import { FamilyTimeline } from './FamilyTimeline'

type Mode = 'cards' | 'table' | 'timeline' | 'stats'

const MODES: { id: Mode; icon: LucideIcon }[] = [
  { id: 'cards', icon: LayoutGrid },
  { id: 'table', icon: Table2 },
  { id: 'timeline', icon: GanttChart },
  { id: 'stats', icon: BarChart3 }
]

const PREFS_KEY = 'treemonk.families'

function loadPrefs(): { mode: Mode; sort: FamilySort } {
  let saved: { mode?: Mode; sort?: FamilySort } | null = null
  try {
    saved = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null')
  } catch {
    /* unreadable: as if nothing had been saved */
  }
  return {
    mode: MODES.find((m) => m.id === saved?.mode)?.id ?? 'cards',
    sort: FAMILY_SORTS.find((s) => s === saved?.sort) ?? 'marriageAsc'
  }
}

export function FamiliesView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const families = useAppStore((s) => s.families)
  const total = useShownTree().families.length
  const peopleById = useAppStore((s) => s.peopleById)
  const aliases = useAppStore((s) => s.aliases)
  const events = useFamilyEvents()

  const [prefs, setPrefs] = useState(loadPrefs)
  const { mode, sort } = prefs
  const setPref = (part: Partial<typeof prefs>): void => setPrefs((p) => ({ ...p, ...part }))
  useEffect(() => localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)), [prefs])

  const [scope, setScope] = useState<DashboardScope>('all')
  const [spouses, setSpouses] = useState(false)
  const scoped = useScopedPeople(scope, spouses)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(NO_FAMILY_FILTER)
  const change = (part: Partial<FamilyFilter>): void => setFilter((f) => ({ ...f, ...part }))
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const all = useMemo(() => buildFamilyRows(families, peopleById, events), [families, peopleById, events])
  const ancestry = useMemo(
    () =>
      sharedAncestry(
        families,
        new Set(peopleById.keys()),
        all.flatMap((r) => (r.husband && r.wife ? [{ familyId: r.family.id, a: r.husband.id, b: r.wife.id }] : []))
      ),
    [families, peopleById, all]
  )
  const aliasNames = useMemo(() => aliasMap(aliases), [aliases])
  const found = useMemo(() => {
    const around = scoped.isAll ? null : new Set(scoped.families.map((f) => f.id))
    const matching = filterFamilies(around ? all.filter((r) => around.has(r.family.id)) : all, filter, ancestry)
    return query.trim() ? searchFamilies(matching, query, aliasNames) : sortFamilies(matching, sort, i18n.language)
  }, [all, scope, scoped, filter, ancestry, query, aliasNames, sort, i18n.language])

  useEscape(() => setSelectedId(null), !!selectedId)

  const kinds = {
    married: t('relationship.married'),
    partner: t('relationship.partner'),
    other: t('families.kind.other')
  }
  const kids = { with: t('families.kids.with'), without: t('families.kids.without') }
  const chips: FilterChip[] = [
    ...(filter.kind ? [{ key: 'kind', label: kinds[filter.kind], onRemove: () => change({ kind: '' }) }] : []),
    ...(filter.kids ? [{ key: 'kids', label: kids[filter.kids], onRemove: () => change({ kids: '' }) }] : []),
    ...(filter.from || filter.to
      ? [
          {
            key: 'married',
            label: `${t('families.detail.wedding')}: ${filter.from || '…'}–${filter.to || '…'}`,
            onRemove: () => change({ from: '', to: '' })
          }
        ]
      : []),
    ...(filter.place.trim()
      ? [{ key: 'place', label: `${t('person.place')}: ${filter.place.trim()}`, onRemove: () => change({ place: '' }) }]
      : []),
    ...filter.traits.map((trait) => ({
      key: trait,
      label: t(`families.trait.${trait}`),
      onRemove: () => change({ traits: toggled(filter.traits, trait, false) })
    }))
  ]
  const clear = (): void => setFilter(NO_FAMILY_FILTER)
  const showAll = (): void => {
    setQuery('')
    clear()
    setScope('all')
  }

  const asked = JSON.stringify([scope, spouses, filter, query, sort])
  const list = { rows: found, ancestry, selectedId, onSelect: setSelectedId, resetKey: asked }
  const selected = all.find((r) => r.family.id === selectedId)

  return (
    <Page data-testid="families-view">
      <PageHeader
        view="families"
        subtitle={
          found.length === total
            ? t('stats.nFamilies', { count: total })
            : t('families.foundOf', { found: formatNumber(found.length), count: total })
        }
        actions={
          <Segmented
            value={mode}
            onChange={(id) => setPref({ mode: id })}
            options={MODES.map(({ id, icon: Icon }) => ({
              value: id,
              icon: <Icon className="h-4 w-4" />,
              label: t(`families.view.${id}`),
              testId: `families-mode-${id}`
            }))}
          />
        }
      />
      <PageToolbar>
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={t('families.search')}
            className="min-w-44 max-w-xs flex-1"
          />
          <ScopePicker value={scope} onChange={setScope} spouses={spouses} onSpousesChange={setSpouses} />
          <FilterPopover count={chips.length} onClear={clear}>
            <FilterSection title={t('relationship.title')}>
              <Segmented
                fill
                size="sm"
                aria-label={t('relationship.title')}
                value={filter.kind}
                onChange={(kind) => change({ kind })}
                options={[
                  { value: '', label: t('families.kind.all') },
                  { value: 'married', label: kinds.married },
                  { value: 'partner', label: kinds.partner },
                  { value: 'other', label: kinds.other }
                ]}
              />
            </FilterSection>
            <FilterSection title={t('person.children')}>
              <Segmented
                fill
                size="sm"
                aria-label={t('person.children')}
                value={filter.kids}
                onChange={(value) => change({ kids: value })}
                options={[
                  { value: '', label: t('families.kids.all') },
                  { value: 'with', label: kids.with },
                  { value: 'without', label: kids.without }
                ]}
              />
            </FilterSection>
            <FilterSection title={t('families.detail.wedding')}>
              <YearRange
                from={filter.from}
                to={filter.to}
                onChange={change}
                fromLabel={t('families.marriedFrom')}
                toLabel={t('families.marriedTo')}
              />
              <SuggestInput
                from="place"
                icon={MapPin}
                value={filter.place}
                onValueChange={(place) => change({ place })}
                placeholder={t('person.place')}
                aria-label={t('person.place')}
              />
            </FilterSection>
            <FilterSection title={t('families.traitsLabel')}>
              {FAMILY_TRAITS.map((trait) => (
                <Check
                  key={trait}
                  label={t(`families.trait.${trait}`)}
                  checked={filter.traits.includes(trait)}
                  onChange={(on) => change({ traits: toggled(filter.traits, trait, on) })}
                />
              ))}
            </FilterSection>
          </FilterPopover>
          {mode !== 'stats' && (
            <Select
              align="end"
              className="ml-auto"
              icon={<ArrowDownUp />}
              label={t('people.sortLabel')}
              value={sort}
              onChange={(value) => setPref({ sort: value })}
              options={FAMILY_SORTS.map((value) => ({ value, label: t(`families.sort.${value}`) }))}
            />
          )}
        </div>
        <FilterChips chips={chips} onClear={clear} />
      </PageToolbar>

      <div className="relative flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          {families.length === 0 ? (
            <EmptyState icon={HeartHandshake} title={t('families.empty')} note={t('families.emptyHint')} />
          ) : found.length === 0 ? (
            <EmptyState icon={HeartHandshake} title={t('families.noMatch')}>
              <Button variant="outline" onClick={showAll}>
                {t('people.clear')}
              </Button>
            </EmptyState>
          ) : mode === 'table' ? (
            <FamilyTable {...list} sort={sort} onSort={(value) => setPref({ sort: value })} />
          ) : mode === 'timeline' ? (
            <FamilyTimeline {...list} />
          ) : mode === 'stats' ? (
            <FamilyInsights
              {...list}
              onShowRelated={() => {
                change({ traits: ['related'] })
                setPref({ mode: 'cards' })
              }}
            />
          ) : (
            <FamilyCards {...list} />
          )}
        </div>
        {selected && (
          <FamilyDetail
            key={selected.family.id}
            row={selected}
            ancestry={ancestry.get(selected.family.id)}
            onClose={() => setSelectedId(null)}
          />
        )}
      </div>
    </Page>
  )
}
