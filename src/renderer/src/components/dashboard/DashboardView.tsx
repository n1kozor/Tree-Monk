import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Briefcase, ChevronsUp, LayoutDashboard, MapPin, Type, UsersRound } from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'
import { PeopleListDialog, type ListOf } from '@/components/common/PeopleListDialog'
import { ScopePicker, useScopedPeople } from '@/components/common/ScopePicker'
import { PageBody, PageHeader } from '@/components/layout/Page'
import { PageTabs, type PageTab } from '@/components/layout/PageTabs'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { useFamilyEvents } from '@/hooks/useFamilyEvents'
import { usePlaceNames } from '@/hooks/usePlaceNames'
import { buildFamilyRows } from '@/lib/familyStats'
import { buildFacts, generationCount, lineParents } from '@/lib/stats'
import { useAppStore } from '@/store/useAppStore'
import { useDashboardSettings } from '@/store/useDashboardSettings'
import { Ancestors } from './Ancestors'
import { StatsProvider, type Stats } from './context'
import { Names, Occupations, Places } from './Groups'
import { Overview } from './Overview'
import { Population } from './Population'

/** The tree in numbers. Everything counted opens the list of those behind it. */
export function DashboardView(): JSX.Element {
  const { t } = useTranslation()
  const people = useAppStore((s) => s.people)
  const byId = useAppStore((s) => s.peopleById)
  const families = useAppStore((s) => s.families)
  const occupations = useAppStore((s) => s.occupations)
  const selectPerson = useAppStore((s) => s.selectPerson)
  const { scope, spouses, set } = useDashboardSettings()
  const scoped = useScopedPeople(scope, spouses)
  const canonPlace = usePlaceNames()
  const events = useFamilyEvents()
  const [tab, setTab] = useState('overview')
  const [list, setList] = useState<ListOf | null>(null)

  const stats = useMemo((): Stats => {
    const now = new Date().getFullYear()
    const inScope = new Set(scoped.families.map((f) => f.id))
    return {
      now,
      // Worked out for the whole tree, then narrowed down: children outside the
      // scope still tell when somebody lived, other marriages that this is a second.
      facts: buildFacts(people, families, { occupations, canonPlace, now }).filter((f) => scoped.ids.has(f.id)),
      rows: buildFamilyRows(families, byId, events, now).filter((r) => inScope.has(r.family.id)),
      openList: (title, ids, of = 'people') => setList({ title, ids, of }),
      openPerson: selectPerson
    }
  }, [people, families, occupations, canonPlace, scoped, byId, events, selectPerson])
  const generations = useMemo(
    () => generationCount(scoped.ids, lineParents(scoped.families, scoped.ids)),
    [scoped]
  )

  const root = scoped.root
  const tabs: PageTab[] = [
    { id: 'overview', label: t('stats.tab.overview'), icon: LayoutDashboard },
    ...(root ? [{ id: 'ancestors', label: t('stats.tab.ancestors'), icon: ChevronsUp }] : []),
    { id: 'population', label: t('stats.tab.population'), icon: UsersRound },
    { id: 'names', label: t('stats.tab.names'), icon: Type },
    { id: 'places', label: t('stats.tab.places'), icon: MapPin },
    { id: 'occupations', label: t('stats.tab.occupations'), icon: Briefcase }
  ]

  return (
    <StatsProvider value={stats}>
      <Tabs
        value={tabs.some((it) => it.id === tab) ? tab : 'overview'}
        onValueChange={setTab}
        className="flex h-full min-h-0 w-full flex-col overflow-hidden"
      >
        <PageHeader
          view="dashboard"
          subtitle={[
            t('stats.nPeople', { count: stats.facts.length }),
            t('stats.nFamilies', { count: stats.rows.length }),
            t('stats.nGenerations', { count: generations })
          ].join(' · ')}
          actions={
            <ScopePicker
              value={scope}
              onChange={(next) => set({ scope: next })}
              spouses={spouses}
              onSpousesChange={(next) => set({ spouses: next })}
            />
          }
        />
        {stats.facts.length === 0 ? (
          <EmptyState icon={UsersRound} title={t(people.length ? 'stats.nobody' : 'dashboard.empty')}>
            {people.length > 0 && (
              <Button variant="outline" onClick={() => set({ scope: 'all' })}>
                {t('dashboard.scope.all')}
              </Button>
            )}
          </EmptyState>
        ) : (
          <>
            <PageTabs tabs={tabs} label={t('stats.sections')} />
            <PageBody key={tab}>
              <TabsContent value="overview" className="mt-0">
                <Overview generations={generations} onTab={setTab} />
              </TabsContent>
              {root && (
                <TabsContent value="ancestors" className="mt-0">
                  <Ancestors root={root} />
                </TabsContent>
              )}
              <TabsContent value="population" className="mt-0">
                <Population />
              </TabsContent>
              <TabsContent value="names" className="mt-0">
                <Names />
              </TabsContent>
              <TabsContent value="places" className="mt-0">
                <Places />
              </TabsContent>
              <TabsContent value="occupations" className="mt-0">
                <Occupations />
              </TabsContent>
            </PageBody>
          </>
        )}
      </Tabs>
      <PeopleListDialog
        list={list}
        onClose={() => setList(null)}
        onOpen={(id) => {
          setList(null)
          selectPerson(id)
        }}
      />
    </StatsProvider>
  )
}
