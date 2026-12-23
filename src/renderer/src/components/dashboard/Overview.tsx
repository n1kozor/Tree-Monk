import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CalendarRange,
  ChevronRight,
  Heart,
  Layers,
  ListChecks,
  MapPin,
  Trophy,
  Type,
  UserRound,
  Users,
  type LucideIcon
} from 'lucide-react'
import type { Person } from '@shared/types'
import { BarList } from '@/components/charts/BarList'
import { ChartLegend, type ChartSeries } from '@/components/charts/ChartTip'
import { ColumnChart } from '@/components/charts/ColumnChart'
import { QualityRing } from '@/components/common/QualityRing'
import { RecordTile } from '@/components/common/RecordTile'
import { Button } from '@/components/ui/button'
import { SectionCard } from '@/components/ui/card'
import { StatCard } from '@/components/ui/stat-card'
import { useSourcedPeople } from '@/hooks/useSourcedPeople'
import { aggregateQuality } from '@/lib/completeness'
import { childrenPerFamily } from '@/lib/familyStats'
import {
  birthPlaces,
  eventsInTime,
  gaps,
  givenNames,
  records,
  surnames,
  type Group,
  type RecordEntry
} from '@/lib/stats'
import { formatNumber, sentenceCase } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useQualitySettings } from '@/store/useQualitySettings'
import { useStats } from './context'
import { NoData } from './NoData'

export function Overview({
  generations,
  onTab
}: {
  generations: number
  onTab: (tab: string) => void
}): JSX.Element {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-6">
      <Totals generations={generations} />
      <BirthsAndDeaths />
      <Completeness />
      <Largest onTab={onTab} />
      <Records />
    </div>
  )
}

function Totals({ generations }: { generations: number }): JSX.Element {
  const { t } = useTranslation()
  const { facts, rows, openList } = useStats()
  const count = (sex: Person['sex']): number => facts.filter((f) => f.person.sex === sex).length
  const unknown = count('U')

  const children = childrenPerFamily(rows)

  const years = facts.flatMap((f) => [f.birthYear, f.deathYear]).filter((y): y is number => y != null)
  const first = years.reduce((a, b) => Math.min(a, b), Infinity)
  const last = years.reduce((a, b) => Math.max(a, b), -Infinity)

  return (
    <div className="col-span-full grid grid-cols-2 gap-4 xl:grid-cols-4">
      <StatCard
        icon={Users}
        label={t('dashboard.kpiPeople')}
        value={formatNumber(facts.length)}
        note={[
          t('stats.nMen', { count: count('M') }),
          t('stats.nWomen', { count: count('F') }),
          unknown > 0 && t('stats.nUnknownSex', { count: unknown })
        ]
          .filter(Boolean)
          .join(' · ')}
        onClick={() => openList(t('dashboard.kpiPeople'), facts.map((f) => f.id))}
      />
      <StatCard
        icon={Heart}
        tone="family"
        label={t('dashboard.kpiFamilies')}
        value={formatNumber(rows.length)}
        note={children != null && t('stats.childrenPerFamily', { children: formatNumber(children, 1) })}
        onClick={() => openList(t('dashboard.kpiFamilies'), rows.map((r) => r.family.id), 'families')}
      />
      <StatCard
        icon={Layers}
        tone="line"
        label={t('dashboard.generationsLabel')}
        value={formatNumber(generations)}
        note={t('stats.longestLine')}
      />
      <StatCard
        icon={CalendarRange}
        tone="time"
        label={t('dashboard.kpiTimeSpan')}
        value={years.length ? `${first}–${last}` : '—'}
        note={last > first && t('dashboard.yearsN', { count: last - first })}
      />
    </div>
  )
}

function BirthsAndDeaths(): JSX.Element {
  const { t } = useTranslation()
  const { facts, rows, openList } = useStats()
  const { periods, births, deaths } = useMemo(() => eventsInTime(facts, rows), [facts, rows])
  const series: [ChartSeries, ChartSeries] = [
    { label: t('dashboard.births'), color: 'hsl(var(--chart))' },
    { label: t('dashboard.deaths'), color: 'hsl(var(--chart-quiet))' }
  ]
  const span = (i: number): string => `${periods[i].from}–${periods[i].to}`
  return (
    <SectionCard
      icon={CalendarRange}
      tone="time"
      title={t('stats.birthsDeaths')}
      aside={<ChartLegend series={series} />}
      className="col-span-full xl:col-span-4"
    >
      {periods.length ? (
        <ColumnChart
          time
          height={248}
          label={t('stats.birthsDeaths')}
          series={series}
          columns={periods.map((p, i) => ({
            key: p.from,
            label: String(p.from),
            title: span(i),
            values: [births[i].length, deaths[i].length]
          }))}
          onOpen={(i, side) =>
            side
              ? openList(t('stats.diedBetween', { period: span(i) }), deaths[i])
              : openList(t('stats.bornBetween', { period: span(i) }), births[i])
          }
        />
      ) : (
        <NoData />
      )}
    </SectionCard>
  )
}

function Completeness(): JSX.Element {
  const { t, i18n } = useTranslation()
  const { facts, rows, openList } = useStats()
  const weights = useQualitySettings((s) => s.weights)
  const withOccupation = useAppStore((s) => s.occupationPersonIds)
  const sourced = useSourcedPeople()
  const list = useMemo(
    () => gaps(facts, rows, { weights, sourced }).filter((g) => g.missing.length),
    [facts, rows, weights, sourced]
  )
  const score = useMemo(
    () => aggregateQuality(facts.map((f) => f.person), withOccupation, weights),
    [facts, withOccupation, weights]
  )
  return (
    <SectionCard
      icon={ListChecks}
      title={t('dashboard.completeness')}
      note={t('dashboard.quickWinsHint')}
      aside={<QualityRing value={score} size={44} strokeWidth={5} />}
      className="xl:col-span-2"
    >
      <BarList
        first={list.length}
        rows={list.map((g) => ({
          key: g.field,
          label: sentenceCase(t(`stats.field.${g.field}`), i18n.language),
          value: g.due.length - g.missing.length,
          of: g.due.length,
          text: t('stats.missingN', { count: g.missing.length })
        }))}
        onOpen={({ key }) => {
          const gap = list.find((g) => g.field === key)!
          openList(t('stats.missingField', { field: t(`stats.field.${gap.field}`) }), gap.missing, gap.of)
        }}
      />
    </SectionCard>
  )
}

/** How many of a kind the overview shows before it sends the reader on. */
const TOP = 7

function Largest({ onTab }: { onTab: (tab: string) => void }): JSX.Element {
  const { t } = useTranslation()
  const { facts } = useStats()
  const families = useMemo(() => surnames(facts), [facts])
  const places = useMemo(() => birthPlaces(facts), [facts])
  const given = useMemo(
    () =>
      [
        ...givenNames(facts, 'M').map((g) => ({ ...g, key: `m-${g.key}` })),
        ...givenNames(facts, 'F').map((g) => ({ ...g, key: `f-${g.key}` }))
      ].sort((a, b) => b.ids.length - a.ids.length),
    [facts]
  )
  return (
    <>
      <TopList icon={Type} title={t('dashboard.topSurnames')} groups={families} onAll={() => onTab('names')} />
      <TopList icon={UserRound} title={t('dashboard.topGivenNames')} groups={given} onAll={() => onTab('names')} />
      <TopList icon={MapPin} title={t('dashboard.topPlaces')} groups={places} onAll={() => onTab('places')} />
    </>
  )
}

function TopList({
  icon,
  title,
  groups,
  onAll
}: {
  icon: LucideIcon
  title: string
  groups: readonly Group[]
  onAll: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const { openList } = useStats()
  return (
    <SectionCard
      icon={icon}
      title={title}
      aside={
        groups.length > TOP && (
          <Button variant="ghost" size="sm" className="-mr-2 gap-1 text-primary" onClick={onAll}>
            {t('stats.showAll', { count: groups.length })}
            <ChevronRight />
          </Button>
        )
      }
      className="xl:col-span-2"
    >
      {groups.length ? (
        <BarList
          rows={groups.slice(0, TOP).map((g) => ({ key: g.key, label: g.label, value: g.ids.length }))}
          onOpen={(row) => openList(row.label, groups.find((g) => g.key === row.key)!.ids)}
        />
      ) : (
        <NoData />
      )}
    </SectionCard>
  )
}

function Records(): JSX.Element | null {
  const { t } = useTranslation()
  const { facts, rows, openList, openPerson } = useStats()
  const byId = useAppStore((s) => s.peopleById)
  const entries = useMemo(() => records(facts, rows), [facts, rows])
  if (!entries.length) return null

  const valueOf = ({ key, value }: RecordEntry): string =>
    key === 'earliestBirth' || key === 'latestBirth'
      ? String(value)
      : key === 'mostChildren'
        ? t('families.childrenN', { count: value })
        : t('dashboard.yearsN', { count: value })
  return (
    <SectionCard
      icon={Trophy}
      tone="time"
      title={t('stats.records')}
      className="col-span-full"
      bodyClassName="grid gap-x-3 gap-y-1 px-3 sm:grid-cols-2 xl:grid-cols-4"
    >
      {entries.map((entry) => {
        const label = t(`stats.record.${entry.key}`)
        const [first, ...others] = entry.holders
        return (
          <RecordTile
            key={entry.key}
            label={label}
            value={valueOf(entry)}
            people={first.flatMap((id) => byId.get(id) ?? [])}
            others={others.length > 0 && t('stats.andMore', { count: others.length })}
            onClick={() =>
              others.length || first.length > 1 ? openList(label, entry.holders.flat()) : openPerson(first[0])
            }
          />
        )
      })}
    </SectionCard>
  )
}
