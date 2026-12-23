import { useState } from 'react'
import { FileText, NotebookPen, UserRound, UsersRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PersonIssues } from '@/components/issues/PersonIssues'
import { CardColumns } from '@/components/layout/Page'
import type { PageTab } from '@/components/layout/PageTabs'
import { IdentityCard } from '@/components/person/IdentityCard'
import { PersonAliases } from '@/components/person/PersonAliases'
import { PersonAttributes } from '@/components/person/PersonAttributes'
import { PersonCollaborations } from '@/components/person/PersonCollaborations'
import { PersonEvents } from '@/components/person/PersonEvents'
import { PersonFamily } from '@/components/person/PersonFamily'
import { PersonGodchildren } from '@/components/person/PersonGodchildren'
import { PersonNotes } from '@/components/person/PersonNotes'
import { PersonOccupations } from '@/components/person/PersonOccupations'
import { PersonParticipations } from '@/components/person/PersonParticipations'
import { PersonResearch } from '@/components/person/PersonResearch'
import { PersonSources } from '@/components/person/PersonSources'
import { PersonTodos } from '@/components/person/PersonTodos'
import { VitalEvents } from '@/components/person/VitalEvents'
import { TabsContent } from '@/components/ui/tabs'
import { PersonVoiceNotes } from '@/components/voice/PersonVoiceNotes'
import type { PersonRecord } from '@/hooks/usePersonRecord'
import { usePersonSources, type PersonSourceData } from '@/hooks/usePersonSources'
import { useRelatives } from '@/hooks/useRelatives'
import { useAppStore } from '@/store/useAppStore'

/*
 * What there is to know about somebody, in four parts. Their page and the side panel
 * show the same: the cards stand next to each other where there is room for it.
 */

export interface PersonParts {
  record: PersonRecord
  sources: PersonSourceData
  tabs: PageTab[]
  tab: string
  openTab: (id: string) => void
}

export function usePersonParts(record: PersonRecord): PersonParts {
  const { t } = useTranslation()
  const { id } = record.person
  const [tab, setTab] = useState('overview')
  const sources = usePersonSources(id)
  const { parents, spouses, children } = useRelatives()(id)
  const research = useAppStore(
    (s) => (s.researchByPerson.get(id)?.length ?? 0) + (s.todosByPerson.get(id)?.length ?? 0)
  )
  return {
    record,
    sources,
    tab,
    openTab: (next) => {
      // The fields are gone before they notice that they were left.
      void record.saveAll()
      setTab(next)
    },
    tabs: [
      { id: 'overview', label: t('person.overview'), icon: UserRound },
      {
        id: 'family',
        label: t('person.family'),
        icon: UsersRound,
        count: parents.length + spouses.length + children.length
      },
      {
        id: 'sources',
        label: t('person.sources'),
        icon: FileText,
        count: sources.documents.length + sources.citations.length
      },
      { id: 'research', label: t('person.research'), icon: NotebookPen, count: research }
    ]
  }
}

const SIDE_BY_SIDE =
  'grid items-start gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr))]'

export function PersonOverview({ record, sources }: PersonParts): JSX.Element {
  const { id } = record.person
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PersonIssues personId={id} />
      <IdentityCard record={record} />
      <VitalEvents record={record} sources={sources} />
      <PersonNotes record={record} />
      <CardColumns>
        <PersonOccupations personId={id} />
        <PersonAliases personId={id} />
        <PersonEvents personId={id} />
        <PersonAttributes personId={id} />
      </CardColumns>
      <PersonVoiceNotes personId={id} />
      <PersonParticipations personId={id} />
      <PersonCollaborations personId={id} />
    </div>
  )
}

/** All but the overview, whose place depends on what else is there. */
export function OtherPersonParts({ record: { person }, sources }: PersonParts): JSX.Element {
  return (
    <>
      <TabsContent value="family" className="mt-0 space-y-4">
        <div className={SIDE_BY_SIDE}>
          <PersonFamily key={person.id} person={person} />
        </div>
        <PersonGodchildren personId={person.id} />
      </TabsContent>
      <TabsContent value="sources" className="mt-0 space-y-4">
        <PersonSources personId={person.id} sources={sources} />
      </TabsContent>
      <TabsContent value="research" className="mt-0">
        <div className={SIDE_BY_SIDE}>
          <PersonResearch personId={person.id} />
          <PersonTodos personId={person.id} />
        </div>
      </TabsContent>
    </>
  )
}
