import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Person } from '@shared/types'
import { PageBody, PageHeader } from '@/components/layout/Page'
import { PageTabs } from '@/components/layout/PageTabs'
import { PersonActions, PersonMenu, VerifiedButton } from '@/components/person/PersonActions'
import { PersonHead, QualityGauge } from '@/components/person/PersonHead'
import { OtherPersonParts, PersonOverview, usePersonParts } from '@/components/person/PersonParts'
import { PersonTimeline } from '@/components/person/PersonTimeline'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { usePersonRecord } from '@/hooks/usePersonRecord'
import { useAppStore } from '@/store/useAppStore'

function Profile({ stored }: { stored: Person }): JSX.Element {
  const { t } = useTranslation()
  const closeProfile = useAppStore((s) => s.closeProfile)
  const record = usePersonRecord(stored)
  const parts = usePersonParts(record)
  const { person } = record
  return (
    <Tabs
      value={parts.tab}
      onValueChange={parts.openTab}
      className="flex h-full min-h-0 w-full flex-col overflow-hidden"
      data-testid="person-profile"
    >
      <PageHeader
        head={
          <>
            <Button variant="ghost" size="icon" title={t('common.back')} onClick={closeProfile} className="-ml-2 shrink-0">
              <ArrowLeft />
            </Button>
            <PersonHead person={person} large />
          </>
        }
        actions={
          <>
            <PersonActions record={record} />
            {/* In a narrow window these go to the next line together. */}
            <div className="flex items-center gap-2">
              <PersonMenu person={person} />
              <VerifiedButton record={record} />
              <QualityGauge person={person} size={44} />
            </div>
          </>
        }
      />
      <PageTabs tabs={parts.tabs} label={t('person.profile')} />
      {/* Its height is what the timeline measures itself by. */}
      <PageBody key={parts.tab} style={{ containerType: 'size' }}>
        <TabsContent
          value="overview"
          className="mt-0 grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]"
        >
          <PersonOverview {...parts} />
          <PersonTimeline person={person} className="xl:sticky xl:top-5 xl:max-h-[calc(100cqh-2.5rem)]" />
        </TabsContent>
        <OtherPersonParts {...parts} />
      </PageBody>
    </Tabs>
  )
}

/** Everything about one person, on a page of its own. */
export function ProfileView({ personId }: { personId: string }): JSX.Element | null {
  const stored = useAppStore((s) => s.peopleById.get(personId))
  return stored ? <Profile key={stored.id} stored={stored} /> : null
}
