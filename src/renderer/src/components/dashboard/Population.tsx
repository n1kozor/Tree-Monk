import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarDays, CalendarHeart, Cross, HeartPulse, Hourglass, Sprout, UserRound } from 'lucide-react'
import { ColumnChart } from '@/components/charts/ColumnChart'
import { RangeTable } from '@/components/charts/RangeTable'
import { SectionCard } from '@/components/ui/card'
import { Segmented } from '@/components/ui/segmented'
import { StatCard } from '@/components/ui/stat-card'
import { useMonthNames } from '@/hooks/useMonthNames'
import { multiples } from '@/lib/chartScale'
import {
  agesAtDeath,
  eventsByMonth,
  lifespansByBirth,
  marriageAges,
  medianWeddingAges,
  type EventsByMonth,
  type Facts,
  type Period
} from '@/lib/stats'
import { formatNumber, sentenceCase } from '@/lib/utils'
import { useStats } from './context'
import { NoData } from './NoData'

const CHART = 'hsl(var(--chart))'
const WOMEN = 'hsl(var(--chart-women))'
const HEIGHT = 216

const years = (p: Period): string => `${p.from}–${p.to}`

export function Population(): JSX.Element {
  return (
    <div className="space-y-4">
      <Sums />
      <div className="grid gap-4 xl:grid-cols-2">
        <AgesAtDeath />
        <Lifespans />
        <Months />
        <WeddingAges />
      </div>
    </div>
  )
}

function Sums(): JSX.Element {
  const { t, i18n } = useTranslation()
  const { facts, openList } = useStats()
  const those = (test: (f: Facts) => boolean): string[] => facts.filter(test).map((f) => f.id)
  const ages = facts.flatMap((f) => (f.age == null ? [] : [f.age]))
  const share = (ids: readonly string[]): string =>
    (ids.length / facts.length).toLocaleString(i18n.language, { style: 'percent' })

  const men = those((f) => f.person.sex === 'M')
  const women = those((f) => f.person.sex === 'F')
  const living = those((f) => f.status === 'living')
  const dead = those((f) => f.status !== 'living')
  const cards = [
    { icon: UserRound, tone: 'brand', label: sentenceCase(t('stats.husbands'), i18n.language), ids: men, note: share(men) },
    { icon: UserRound, tone: 'family', label: sentenceCase(t('stats.wives'), i18n.language), ids: women, note: share(women) },
    { icon: Sprout, tone: 'time', label: t('stats.alive'), ids: living, note: share(living) },
    {
      icon: Cross,
      tone: 'quiet',
      label: t('stats.dead'),
      ids: dead,
      note:
        ages.length > 0 &&
        t('stats.livedOnAverage', { count: Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) })
    }
  ] as const
  return (
    <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
      {cards.map(({ ids, ...card }) => (
        <StatCard
          key={card.label}
          {...card}
          value={formatNumber(ids.length)}
          onClick={ids.length ? () => openList(card.label, ids) : undefined}
        />
      ))}
    </div>
  )
}

function AgesAtDeath(): JSX.Element {
  const { t } = useTranslation()
  const { facts, openList } = useStats()
  const bands = useMemo(() => agesAtDeath(facts), [facts])
  const title = (i: number): string => t('stats.diedAged', { from: bands[i].from, to: bands[i].to })
  return (
    <SectionCard icon={Hourglass} tone="time" title={t('stats.ageAtDeath')}>
      {bands.some((b) => b.ids.length) ? (
        <ColumnChart
          height={HEIGHT}
          label={t('stats.ageAtDeath')}
          series={[{ label: t('stats.people'), color: CHART }]}
          columns={bands.map((b, i) => ({
            key: b.from,
            label: b.from < 100 ? `${b.from}–${b.to}` : '100+',
            title: title(i),
            values: [b.ids.length]
          }))}
          onOpen={(i) => openList(title(i), bands[i].ids)}
        />
      ) : (
        <NoData />
      )}
    </SectionCard>
  )
}

function Lifespans(): JSX.Element {
  const { t } = useTranslation()
  const { facts, now, openList } = useStats()
  const { rows, openFrom } = useMemo(() => lifespansByBirth(facts, now), [facts, now])
  const drawn = rows.flatMap((r) => (r.median == null ? [] : [{ ...r, median: r.median }]))
  return (
    <SectionCard
      icon={HeartPulse}
      title={t('stats.lifespans')}
      note={openFrom != null && t('stats.lifespansOpen', { year: openFrom })}
    >
      {drawn.length ? (
        <>
          <RangeTable
            ticks={[0, 20, 40, 60, 80, 100]}
            heads={[{ label: t('stats.median') }, { label: t('stats.people') }]}
            rows={drawn.map((r) => ({
              key: r.period.from,
              label: years(r.period),
              band: r.quartiles,
              dots: [{ value: r.median, color: CHART }],
              cells: [formatNumber(r.median), formatNumber(r.ids.length)]
            }))}
            onOpen={(i) => openList(t('stats.bornBetween', { period: years(drawn[i].period) }), drawn[i].ids)}
          />
          <ul className="mt-1 flex flex-wrap gap-x-5 text-xs leading-5 text-muted-foreground">
            <li className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: CHART }} />
              {t('stats.halfLived')}
            </li>
            <li className="flex items-center gap-1.5">
              <span className="h-2.5 w-6 rounded-full" style={{ background: 'hsl(var(--chart) / 0.25)' }} />
              {t('stats.middleHalf')}
            </li>
          </ul>
        </>
      ) : (
        <NoData />
      )}
    </SectionCard>
  )
}

const EVENTS: { key: keyof EventsByMonth; label: string; color: string }[] = [
  { key: 'births', label: 'dashboard.births', color: CHART },
  { key: 'marriages', label: 'stats.weddings', color: WOMEN },
  { key: 'deaths', label: 'dashboard.deaths', color: 'hsl(var(--chart-quiet))' }
]

function Months(): JSX.Element {
  const { t } = useTranslation()
  const { facts, rows, openList } = useStats()
  const names = useMonthNames()
  const [shown, setShown] = useState(EVENTS[0])
  const lists = useMemo(() => eventsByMonth(facts, rows), [facts, rows])[shown.key]
  return (
    <SectionCard
      icon={CalendarDays}
      tone="time"
      title={t('stats.months')}
      aside={
        <Segmented
          size="sm"
          aria-label={t('stats.months')}
          value={shown.key}
          onChange={(key) => setShown(EVENTS.find((e) => e.key === key)!)}
          options={EVENTS.map((e) => ({ value: e.key, label: t(e.label) }))}
        />
      }
    >
      {lists.some((ids) => ids.length) ? (
        <ColumnChart
          key={shown.key}
          height={HEIGHT}
          label={`${t('stats.months')}: ${t(shown.label)}`}
          series={[{ label: t(shown.label), color: shown.color }]}
          columns={lists.map((ids, i) => ({ key: i, label: names.short[i], title: names.long[i], values: [ids.length] }))}
          onOpen={(i) =>
            openList(`${t(shown.label)}: ${names.long[i]}`, lists[i], shown.key === 'marriages' ? 'families' : 'people')
          }
        />
      ) : (
        <NoData />
      )}
    </SectionCard>
  )
}

function WeddingAges(): JSX.Element {
  const { t, i18n } = useTranslation()
  const { rows, openList } = useStats()
  const cohorts = useMemo(() => marriageAges(rows).filter((c) => c.husband != null || c.wife != null), [rows])
  const { husband, wife } = useMemo(() => medianWeddingAges(rows), [rows])
  const known = cohorts.flatMap((c) => [c.husband, c.wife]).filter((age): age is number => age != null)
  const from = Math.min(15, Math.floor(Math.min(...known) / 5) * 5)
  const to = Math.max(40, Math.ceil(Math.max(...known) / 5) * 5)
  const text = (age: number | null): string => (age == null ? '–' : formatNumber(age))
  return (
    <SectionCard
      icon={CalendarHeart}
      tone="family"
      title={t('stats.weddingAges')}
      note={
        husband != null &&
        wife != null &&
        t('stats.weddingAgesFound', { husband: formatNumber(husband), wife: formatNumber(wife) })
      }
    >
      {cohorts.length ? (
        <RangeTable
          ticks={multiples(from, to, 5)}
          heads={[
            { label: sentenceCase(t('stats.husbands'), i18n.language), color: CHART },
            { label: sentenceCase(t('stats.wives'), i18n.language), color: WOMEN },
            { label: t('stats.couples') }
          ]}
          rows={cohorts.map(({ period, husband, wife, ids }) => ({
            key: period.from,
            label: years(period),
            band: husband == null || wife == null ? null : [Math.min(husband, wife), Math.max(husband, wife)],
            dots: [
              ...(husband == null ? [] : [{ value: husband, color: CHART }]),
              ...(wife == null ? [] : [{ value: wife, color: WOMEN }])
            ],
            cells: [text(husband), text(wife), formatNumber(ids.length)]
          }))}
          onOpen={(i) =>
            openList(t('stats.marriedBetween', { period: years(cohorts[i].period) }), cohorts[i].ids, 'families')
          }
        />
      ) : (
        <NoData />
      )}
    </SectionCard>
  )
}
