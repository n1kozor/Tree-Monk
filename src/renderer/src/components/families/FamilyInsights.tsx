import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Baby,
  BarChart3,
  CalendarDays,
  CalendarHeart,
  CalendarRange,
  Dna,
  HeartHandshake,
  Hourglass,
  Route,
  Trophy,
  Users
} from 'lucide-react'
import type { Person } from '@shared/types'
import { BarList, type BarRow } from '@/components/charts/BarList'
import { ColumnChart, type ChartColumn } from '@/components/charts/ColumnChart'
import { AvatarStack } from '@/components/common/AvatarStack'
import { PeopleListDialog, type ListOf } from '@/components/common/PeopleListDialog'
import { RecordTile } from '@/components/common/RecordTile'
import { NoData } from '@/components/dashboard/NoData'
import { PageBody } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { SectionCard } from '@/components/ui/card'
import { StatCard } from '@/components/ui/stat-card'
import { useMonthNames } from '@/hooks/useMonthNames'
import {
  ANCESTRY_MAX_GEN,
  computeFamilyStats,
  type FamilyRecord,
  type FamilyRow,
  type SharedAncestry
} from '@/lib/familyStats'
import { formatNumber, fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { coupleName } from './parts'

const CHART = 'hsl(var(--chart))'
/** As many couples as fit a page; the list behind the number has them all. */
const COUPLES = 60

type Column = Omit<ChartColumn, 'values'> & { ids: readonly string[] }

/** The families on this page in numbers. A click shows which ones were counted. */
export function FamilyInsights({
  rows,
  ancestry,
  onSelect,
  onShowRelated
}: {
  rows: FamilyRow[]
  ancestry: Map<string, SharedAncestry>
  onSelect: (id: string) => void
  onShowRelated: () => void
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const months = useMonthNames()
  const stats = useMemo(() => computeFamilyStats(rows), [rows])
  const related = useMemo(() => rows.filter((r) => ancestry.has(r.family.id)), [rows, ancestry])
  const [list, setList] = useState<ListOf | null>(null)

  const open = (title: string, ids: readonly string[]): void => setList({ title, ids, of: 'families' })
  const one = (n: number | null): string => (n == null ? '—' : formatNumber(n, 1))
  const share = (ids: readonly string[]): string =>
    (ids.length / rows.length).toLocaleString(i18n.language, { style: 'percent' })

  const chart = (title: string, columns: readonly Column[], options: { color?: string; time?: boolean } = {}): JSX.Element =>
    columns.some((c) => c.ids.length) ? (
      <ColumnChart
        label={title}
        time={options.time}
        series={[{ label: t('dashboard.kpiFamilies'), color: options.color ?? CHART }]}
        columns={columns.map(({ ids, ...column }) => ({ ...column, values: [ids.length] }))}
        onOpen={(i) => open(`${title}: ${columns[i].title}`, columns[i].ids)}
      />
    ) : (
      <NoData />
    )

  const kinds: (BarRow & { ids: string[] })[] = [
    { key: 'married', label: t('relationship.married'), ids: stats.kinds.married },
    { key: 'partner', label: t('relationship.partner'), ids: stats.kinds.partner },
    { key: 'other', label: t('families.kind.other'), ids: stats.kinds.other },
    { key: 'remarriage', label: t('families.trait.remarriage'), ids: stats.remarriage },
    { key: 'divorced', label: t('families.trait.divorced'), ids: stats.divorced }
  ]
    .filter((k) => k.ids.length)
    .map((k) => ({ ...k, value: k.ids.length, of: rows.length }))

  const years = (count: number): string => t('families.years', { count })
  const aged = (count: number): string => t('families.aged', { count })
  const records: { label: string; record: FamilyRecord | null; value: (n: number) => string }[] = [
    { label: t('families.stats.recLargest'), record: stats.records.largest, value: (count) => t('families.childrenN', { count }) },
    { label: t('families.stats.recLongest'), record: stats.records.longest, value: years },
    { label: t('families.stats.recYoungestBride'), record: stats.records.youngestBride, value: aged },
    { label: t('families.stats.recYoungestGroom'), record: stats.records.youngestGroom, value: aged },
    { label: t('families.stats.recAgeGap'), record: stats.records.ageGap, value: years }
  ]

  return (
    <PageBody className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 2xl:grid-cols-6">
        <StatCard
          icon={HeartHandshake}
          tone="family"
          label={t('dashboard.kpiFamilies')}
          value={formatNumber(rows.length)}
          onClick={() => open(t('dashboard.kpiFamilies'), rows.map((r) => r.family.id))}
        />
        <StatCard
          icon={Baby}
          label={t('families.stats.withChildren')}
          value={formatNumber(stats.withChildren.length)}
          note={share(stats.withChildren)}
          onClick={() => open(t('families.stats.withChildren'), stats.withChildren)}
        />
        <StatCard
          icon={Users}
          label={t('dashboard.avgChildren')}
          value={one(stats.avgChildren)}
          note={t('families.stats.avgChildrenSub')}
        />
        <StatCard
          icon={Hourglass}
          tone="time"
          label={t('families.stats.avgDuration')}
          value={stats.avgDuration == null ? '—' : years(Math.round(stats.avgDuration))}
        />
        <StatCard
          icon={CalendarHeart}
          tone="time"
          label={t('families.stats.avgAges')}
          value={`${one(stats.avgAgeHusband)} / ${one(stats.avgAgeWife)}`}
          note={t('families.stats.avgAgesSub')}
        />
        <StatCard
          icon={Dna}
          tone="line"
          label={t('families.stats.related')}
          value={formatNumber(related.length)}
          note={t('families.stats.relatedSub', { count: ANCESTRY_MAX_GEN })}
          onClick={related.length ? onShowRelated : undefined}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <SectionCard icon={BarChart3} title={t('families.stats.decades')} className="xl:col-span-2">
          {chart(
            t('families.stats.decades'),
            stats.decades.map((d) => ({
              key: d.label,
              label: d.label,
              title: `${d.label}–${Number(d.label) + 9}`,
              ids: d.ids
            })),
            { time: true }
          )}
        </SectionCard>
        <SectionCard
          icon={CalendarDays}
          tone="time"
          title={t('families.stats.months')}
          note={t('families.stats.monthsHint')}
        >
          {chart(
            t('families.stats.months'),
            stats.months.map((ids, i) => ({ key: i, label: months.short[i], title: months.long[i], ids })),
            { color: 'hsl(var(--chart-women))' }
          )}
        </SectionCard>
        <SectionCard icon={Baby} title={t('families.stats.childrenDist')}>
          {chart(
            t('families.stats.childrenDist'),
            stats.childrenHistogram.map(({ label, ids }) => ({ key: label, label, title: label, ids }))
          )}
        </SectionCard>
        <SectionCard
          icon={CalendarRange}
          tone="time"
          title={t('families.stats.ageGap')}
          note={t('families.stats.ageGapDesc')}
        >
          {chart(
            t('families.stats.ageGap'),
            [t('families.stats.gapWifeOlder'), '0–4', '5–9', '10–14', '15+'].map((label, i) => ({
              key: i,
              label,
              title: label,
              ids: stats.ageGaps[i]
            }))
          )}
        </SectionCard>
        <SectionCard icon={HeartHandshake} tone="family" title={t('families.stats.kinds')}>
          <BarList rows={kinds} onOpen={(row) => open(row.label, kinds.find((k) => k.key === row.key)!.ids)} />
        </SectionCard>
      </div>

      <SectionCard
        icon={Trophy}
        tone="time"
        title={t('families.stats.records')}
        bodyClassName="grid gap-x-3 gap-y-1 px-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5"
      >
        {records.map(
          ({ label, record, value }) =>
            record && (
              <RecordTile
                key={label}
                label={label}
                value={value(record.value)}
                people={spouses(record.row)}
                onClick={() => onSelect(record.row.family.id)}
              />
            )
        )}
      </SectionCard>

      <SectionCard
        icon={Dna}
        tone="line"
        title={t('families.stats.relatedList')}
        note={t('families.stats.relatedDesc', { count: ANCESTRY_MAX_GEN })}
        bodyClassName="px-3"
      >
        {related.length ? (
          <div className="grid gap-x-3 gap-y-1 lg:grid-cols-2">
            {related.slice(0, COUPLES).map((row) => (
              <RelatedCouple key={row.family.id} row={row} ancestry={ancestry.get(row.family.id)!} onSelect={onSelect} />
            ))}
          </div>
        ) : (
          <p className="py-4 text-center text-[13px] text-muted-foreground">
            {t('families.stats.relatedNone', { count: ANCESTRY_MAX_GEN })}
          </p>
        )}
      </SectionCard>

      <PeopleListDialog
        list={list}
        onClose={() => setList(null)}
        onOpen={(_, family) => {
          setList(null)
          onSelect(family!)
        }}
      />
    </PageBody>
  )
}

const spouses = (row: FamilyRow): Person[] => [row.husband, row.wife].filter((p): p is Person => !!p)

/** Two spouses who descend from the same people, and from whom. */
function RelatedCouple({
  row,
  ancestry,
  onSelect
}: {
  row: FamilyRow
  ancestry: SharedAncestry
  onSelect: (id: string) => void
}): JSX.Element {
  const { t } = useTranslation()
  const byId = useAppStore((s) => s.peopleById)
  const openKinship = useAppStore((s) => s.openKinship)
  const { husband, wife } = row
  const names = ancestry.ancestorIds
    .flatMap((id) => byId.get(id) ?? [])
    .map(fullName)
    .join(' & ')
  return (
    <div className="flex items-center gap-2 rounded-xl pr-2 transition-colors hover:bg-accent">
      <button
        type="button"
        onClick={() => onSelect(row.family.id)}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <AvatarStack people={spouses(row)} size="h-8 w-8" />
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium leading-5">
            {coupleName(row, t('families.unknownSpouse'))}
          </span>
          <span className="block truncate text-xs leading-4 text-muted-foreground">
            {t('families.commonAncestor', { names })} ·{' '}
            {t('families.generationsUp', { genA: ancestry.genA, genB: ancestry.genB })}
          </span>
        </span>
      </button>
      {husband && wife && (
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0"
          title={t('families.detail.openKinship')}
          aria-label={t('families.detail.openKinship')}
          onClick={() => openKinship(wife.id, husband.id)}
        >
          <Route className="h-4 w-4" />
        </Button>
      )}
    </div>
  )
}
