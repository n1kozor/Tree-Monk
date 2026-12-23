import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { EyeOff, History, LayoutDashboard, RefreshCw, TriangleAlert, Users2, Wand2 } from 'lucide-react'
import type { HiddenIssues, ValueKind, ValueMergeRecord } from '@shared/types'
import { Page, PageHeader } from '@/components/layout/Page'
import { PageTabs, type PageTab } from '@/components/layout/PageTabs'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { useAppStore } from '@/store/useAppStore'
import { total, useIssueCount, useIssues } from '@/store/useIssues'
import { AnomaliesPanel } from './AnomaliesPanel'
import { CleanupPanel } from './CleanupPanel'
import { DuplicatesPanel } from './DuplicatesPanel'
import { HiddenPanel } from './HiddenPanel'
import { HistoryPanel } from './HistoryPanel'
import { Overview } from './Overview'
import { VALUE_KINDS } from './issuesShared'

type Section = 'overview' | 'anomalies' | 'duplicates' | 'cleanup' | 'history' | 'hidden'

/** What the user did about issues: spellings unified, findings silenced. */
function useDecisions(): { history: ValueMergeRecord[] | null; hidden: HiddenIssues | null } {
  const people = useAppStore((s) => s.people)
  const { issues, duplicates, spellings } = useIssues()
  const [history, setHistory] = useState<ValueMergeRecord[] | null>(null)
  const [hidden, setHidden] = useState<HiddenIssues | null>(null)
  useEffect(() => {
    void window.api.values.history().then(setHistory)
    void window.api.sanity.hidden().then(setHidden)
  }, [people, issues, duplicates, spellings])
  return { history, hidden }
}

/** Everything that makes the tree less trustworthy, by what can be done about it. */
export function IssuesView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const { issues, duplicates, spellings, scanning, scan } = useIssues()
  const found = useIssueCount()
  const { history, hidden } = useDecisions()

  const [section, setSection] = useState<Section>('overview')
  const [query, setQuery] = useState('')
  const [chosenKind, setKind] = useState<ValueKind | null>(null)
  const kind = chosenKind ?? VALUE_KINDS.find((k) => spellings?.[k]) ?? 'surname'

  const tabs: (PageTab & { id: Section })[] = [
    { id: 'overview', icon: LayoutDashboard, label: t('issues.nav.overview') },
    { id: 'anomalies', icon: TriangleAlert, label: t('issues.nav.anomalies'), count: issues?.length },
    { id: 'duplicates', icon: Users2, label: t('issues.nav.duplicates'), count: duplicates?.length },
    { id: 'cleanup', icon: Wand2, label: t('issues.nav.cleanup'), count: total(spellings) },
    { id: 'history', icon: History, label: t('issues.nav.history'), count: history?.filter((h) => !h.undone).length },
    {
      id: 'hidden',
      icon: EyeOff,
      label: t('issues.nav.hidden'),
      count: hidden ? hidden.anomalies.length + hidden.nameGroups.length + hidden.merges.length : undefined
    }
  ]

  return (
    <Page>
      <Tabs
        value={section}
        onValueChange={(id) => {
          setSection(id as Section)
          setQuery('')
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        <PageHeader
          view="issues"
          subtitle={
            !issues ? t('common.loading') : found ? t('issues.overview.found', { count: found }) : t('issues.overview.allClean')
          }
          actions={
            <Button variant="outline" busy={scanning} onClick={() => void scan(i18n.language)}>
              <RefreshCw />
              {t('issues.rescan')}
            </Button>
          }
        />
        <PageTabs tabs={tabs} />

        <Pane id="overview">
          <Overview
            onRule={(rule) => {
              setQuery(rule)
              setSection('anomalies')
            }}
            onKind={(k) => {
              setKind(k)
              setSection('cleanup')
            }}
            onSection={setSection}
          />
        </Pane>
        <Pane id="anomalies">
          <AnomaliesPanel query={query} onQuery={setQuery} />
        </Pane>
        <Pane id="duplicates">
          <DuplicatesPanel />
        </Pane>
        <Pane id="cleanup">
          <CleanupPanel kind={kind} onKind={setKind} />
        </Pane>
        <Pane id="history">
          <HistoryPanel rows={history} />
        </Pane>
        <Pane id="hidden">
          <HiddenPanel
            hidden={hidden}
            onRestore={(of, key) =>
              void window.api.sanity.restore(of, key).then(() => {
                toast.success(t('issues.restored'))
                return scan(i18n.language)
              })
            }
          />
        </Pane>
      </Tabs>
    </Page>
  )
}

const Pane = ({ id, children }: { id: Section; children: React.ReactNode }): JSX.Element => (
  <TabsContent value={id} className="mt-0 min-h-0 flex-1 flex-col data-[state=active]:flex">
    {children}
  </TabsContent>
)
