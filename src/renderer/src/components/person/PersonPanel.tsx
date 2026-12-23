import { Maximize2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Person } from '@shared/types'
import { PageTabs } from '@/components/layout/PageTabs'
import { PersonActions, PersonMenu, VerifiedButton } from '@/components/person/PersonActions'
import { PersonHead, QualityGauge } from '@/components/person/PersonHead'
import { OtherPersonParts, PersonOverview, usePersonParts } from '@/components/person/PersonParts'
import { PersonTimeline } from '@/components/person/PersonTimeline'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { useEscape } from '@/hooks/useEscape'
import { usePersonRecord } from '@/hooks/usePersonRecord'
import { useAppStore } from '@/store/useAppStore'

function Panel({ stored, onClose }: { stored: Person; onClose: () => void }): JSX.Element {
  const { t } = useTranslation()
  const openProfile = useAppStore((s) => s.openProfile)
  useEscape(onClose)
  const record = usePersonRecord(stored)
  const parts = usePersonParts(record)
  const { person } = record
  return (
    <Tabs
      value={parts.tab}
      onValueChange={parts.openTab}
      className="flex min-h-0 flex-1 animate-panel-swap flex-col"
    >
      <header className="space-y-3 p-4">
        <div className="flex items-start gap-1.5">
          <div className="min-w-0 flex-1">
            <PersonHead person={person} />
          </div>
          <QualityGauge person={person} size={36} />
          <VerifiedButton record={record} size="icon" />
          <Button variant="ghost" size="icon" title={t('common.close')} onClick={onClose}>
            <X />
          </Button>
        </div>
        <div className="flex gap-1.5">
          <Button className="flex-1" title={t('person.openProfileHint')} onClick={() => openProfile(person.id)}>
            <Maximize2 />
            {t('person.openProfile')}
          </Button>
          <PersonMenu person={person} />
        </div>
        <div className="flex flex-wrap gap-1.5 [&>*]:grow [&_button]:px-2">
          <PersonActions record={record} size="sm" />
        </div>
      </header>
      <PageTabs tabs={parts.tabs} label={t('person.profile')} />
      <div key={parts.tab} className="min-h-0 flex-1 overflow-y-auto p-4 pr-1.5 [scrollbar-gutter:stable]">
        <TabsContent value="overview" className="mt-0 space-y-4">
          <PersonOverview {...parts} />
          <PersonTimeline person={person} />
        </TabsContent>
        <OtherPersonParts {...parts} />
      </div>
    </Tabs>
  )
}

/** The same as somebody's page, beside whatever one was looking at. */
export function PersonPanel(): JSX.Element | null {
  const stored = useAppStore((s) => (s.selectedPersonId ? s.peopleById.get(s.selectedPersonId) : undefined))
  const selectPerson = useAppStore((s) => s.selectPerson)
  if (!stored) return null
  const close = (): void => selectPerson(null)
  return (
    <>
      <div
        data-testid="person-panel-backdrop"
        className="fixed inset-0 z-30 bg-black/25 backdrop-blur-md"
        onClick={close}
      />
      <aside
        data-testid="person-panel"
        className="glass-strong fixed right-0 top-0 z-40 flex h-full w-[500px] max-w-[92vw] animate-slide-in flex-col rounded-l-3xl border-l border-border/40"
      >
        {/* Another person comes in with a small movement, so that one sees they changed. */}
        <Panel key={stored.id} stored={stored} onClose={close} />
      </aside>
    </>
  )
}
