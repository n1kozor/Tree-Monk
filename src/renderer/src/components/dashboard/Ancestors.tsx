import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Compass, GitMerge, Layers, Split, UsersRound } from 'lucide-react'
import type { Person } from '@shared/types'
import { BarList } from '@/components/charts/BarList'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SectionCard } from '@/components/ui/card'
import { StatCard } from '@/components/ui/stat-card'
import { ancestorCoverage, lineParents, type OpenEnd } from '@/lib/stats'
import { formatNumber, fullName, yearOf } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useStats } from './context'
import { NoData } from './NoData'

const MISSING = { father: 'stats.missingFather', mother: 'stats.missingMother', both: 'stats.missingBoth' } as const
/** As many open ends as are worth starting with. */
const NEAREST = 10

/** How much of the starting person's pedigree is known, and where to go on. */
export function Ancestors({ root }: { root: Person }): JSX.Element {
  const { t } = useTranslation()
  const { openList } = useStats()
  const people = useAppStore((s) => s.people)
  const families = useAppStore((s) => s.families)
  const setView = useAppStore((s) => s.setView)
  // The whole pedigree, whatever the page is narrowed down to.
  const { generations, openEnds } = useMemo(
    () => ancestorCoverage(root.id, lineParents(families, new Set(people.map((p) => p.id)))),
    [people, families, root.id]
  )
  const ancestors = useMemo(() => [...new Set(generations.flatMap((g) => g.ids))], [generations])
  const places = generations.reduce((sum, g) => sum + g.known, 0)
  const implex = places ? (places - ancestors.length) / places : 0
  const open = openEnds.map((e) => e.id)
  const nameOf = (depth: number): string =>
    depth <= 3 ? t(`stats.generation.${depth}`) : t('stats.generationN', { n: depth })

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard
          icon={UsersRound}
          label={t('stats.knownAncestors')}
          value={formatNumber(ancestors.length)}
          note={t('stats.ancestorsOf', { name: fullName(root) })}
          onClick={ancestors.length ? () => openList(t('stats.knownAncestors'), ancestors) : undefined}
        />
        <StatCard
          icon={Layers}
          tone="line"
          label={t('dashboard.generationsLabel')}
          value={formatNumber(generations.length)}
          note={t('stats.longestLine')}
        />
        <StatCard
          icon={Split}
          tone="time"
          label={t('stats.openLines')}
          value={formatNumber(openEnds.length)}
          note={t('stats.openLinesNote')}
          onClick={open.length ? () => openList(t('stats.openLines'), open) : undefined}
        />
        <StatCard
          icon={GitMerge}
          tone="quiet"
          label={t('nav.collapse')}
          value={`${formatNumber(implex * 100, 1)}%`}
          note={t('stats.implexNote', { people: formatNumber(ancestors.length), places: formatNumber(places) })}
          onClick={() => setView('collapse')}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <SectionCard
          icon={Layers}
          tone="line"
          title={t('stats.byGeneration')}
          note={t('stats.byGenerationNote')}
        >
          {generations.length ? (
            <BarList
              first={12}
              rows={generations.map((g) => ({
                key: String(g.depth),
                label: nameOf(g.depth),
                value: g.known,
                of: g.possible,
                text: `${formatNumber(g.known)} / ${formatNumber(g.possible)}`
              }))}
              onOpen={(row) => openList(row.label, generations[Number(row.key) - 1].ids)}
            />
          ) : (
            <NoData />
          )}
        </SectionCard>

        <SectionCard
          icon={Compass}
          title={t('stats.openEnds')}
          note={t('stats.openEndsNote')}
          aside={
            openEnds.length > NEAREST && (
              <Button
                variant="ghost"
                size="sm"
                className="-mr-2 text-primary"
                onClick={() => openList(t('stats.openEnds'), open)}
              >
                {t('stats.showAll', { count: openEnds.length })}
              </Button>
            )
          }
          bodyClassName="px-3"
        >
          {openEnds.slice(0, NEAREST).map((end) => (
            <OpenEndRow key={end.id} end={end} />
          ))}
        </SectionCard>
      </div>
    </div>
  )
}

function OpenEndRow({ end }: { end: OpenEnd }): JSX.Element | null {
  const { t } = useTranslation()
  const { openPerson } = useStats()
  const person = useAppStore((s) => s.peopleById.get(end.id))
  if (!person) return null
  const detail = [yearOf(person.birthDate ?? person.christeningDate), person.birthPlace].filter(Boolean).join(' · ')
  return (
    <button
      type="button"
      onClick={() => openPerson(person.id)}
      className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <PersonAvatar personId={person.id} name={fullName(person)} sex={person.sex} className="h-8 w-8 text-xs" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium leading-5">{fullName(person)}</span>
        {detail && <span className="block truncate text-xs leading-4 text-muted-foreground">{detail}</span>}
      </span>
      <Badge tone="time">{t(MISSING[end.missing])}</Badge>
    </button>
  )
}
