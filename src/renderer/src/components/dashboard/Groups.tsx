import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Briefcase, Church, Cross, MapPin, Route, Type, UserRound, type LucideIcon } from 'lucide-react'
import { BarList } from '@/components/charts/BarList'
import { SectionCard } from '@/components/ui/card'
import type { Tone } from '@/components/ui/icon-tile'
import {
  birthPlaces,
  deathPlaces,
  givenNames,
  moves,
  occupations,
  religions,
  surnames,
  type Group
} from '@/lib/stats'
import { useStats } from './context'
import { NoData } from './NoData'

/** Rows a list starts with. */
const FIRST = 20

/** The tree's people sorted into groups, the largest first. */
function GroupCard({
  icon,
  tone,
  title,
  note,
  groups,
  color,
  className
}: {
  icon: LucideIcon
  tone?: Tone
  title: string
  note?: string
  groups: readonly (Group & { note?: string })[]
  color?: string
  className?: string
}): JSX.Element {
  const { openList } = useStats()
  return (
    <SectionCard icon={icon} tone={tone} title={title} note={note} className={className}>
      {groups.length ? (
        <BarList
          first={FIRST}
          color={color}
          rows={groups.map((g) => ({ key: g.key, label: g.label, note: g.note, value: g.ids.length }))}
          onOpen={(row) => openList(row.label, groups.find((g) => g.key === row.key)!.ids)}
        />
      ) : (
        <NoData />
      )}
    </SectionCard>
  )
}

export function Names(): JSX.Element {
  const { t } = useTranslation()
  const { facts } = useStats()
  const families = useMemo(
    () =>
      surnames(facts).map((s) => ({
        ...s,
        note: s.from == null ? undefined : s.from === s.to ? String(s.from) : `${s.from}–${s.to}`
      })),
    [facts]
  )
  const men = useMemo(() => givenNames(facts, 'M'), [facts])
  const women = useMemo(() => givenNames(facts, 'F'), [facts])
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
      <GroupCard
        icon={Type}
        title={t('stats.surnames')}
        note={t('stats.surnameYears')}
        groups={families}
        className="lg:col-span-2 xl:col-span-1"
      />
      <GroupCard
        icon={UserRound}
        title={t('stats.menNames')}
        note={t('stats.givenNote')}
        groups={men}
      />
      <GroupCard
        icon={UserRound}
        tone="family"
        title={t('stats.womenNames')}
        note={t('stats.givenNote')}
        groups={women}
        color="hsl(var(--chart-women))"
      />
    </div>
  )
}

export function Places(): JSX.Element {
  const { t } = useTranslation()
  const { facts } = useStats()
  const born = useMemo(() => birthPlaces(facts), [facts])
  const died = useMemo(() => deathPlaces(facts), [facts])
  const routes = useMemo(() => moves(facts), [facts])
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
      <GroupCard icon={MapPin} title={t('stats.birthPlaces')} groups={born} />
      <GroupCard
        icon={Cross}
        tone="quiet"
        title={t('stats.deathPlaces')}
        groups={died}
        color="hsl(var(--chart-quiet))"
      />
      <GroupCard
        icon={Route}
        tone="line"
        title={t('dashboard.migrationTitle')}
        note={t('dashboard.migrationDesc')}
        groups={routes}
        className="lg:col-span-2 xl:col-span-1"
      />
    </div>
  )
}

export function Occupations(): JSX.Element {
  const { t } = useTranslation()
  const { facts } = useStats()
  const jobs = useMemo(() => occupations(facts), [facts])
  const faiths = useMemo(() => religions(facts), [facts])
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <GroupCard icon={Briefcase} title={t('stats.occupations')} groups={jobs} />
      <GroupCard icon={Church} tone="line" title={t('dashboard.religions')} groups={faiths} />
    </div>
  )
}
