import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardList } from 'lucide-react'
import type { ResearchLog } from '@shared/types'
import { ResearchDialog } from '@/components/research/ResearchDialog'
import { ResearchRow } from '@/components/research/ResearchRow'
import { AddButton } from '@/components/ui/add-button'
import { SectionCard } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import { useAppStore } from '@/store/useAppStore'

/** The searches about one person, found or not, so that none is done twice. */
export function PersonResearch({ personId }: { personId: string }): JSX.Element {
  const { t } = useTranslation()
  const logs = useAppStore((s) => s.researchByPerson.get(personId))
  const [editing, setEditing] = useState<ResearchLog | 'new' | null>(null)
  return (
    <>
      <SectionCard
        icon={ClipboardList}
        title={t('research.history')}
        note={!logs && t('research.empty')}
        aside={<AddButton onClick={() => setEditing('new')}>{t('research.add')}</AddButton>}
        bodyClassName="px-2 pb-2"
      >
        {logs?.map((log) => <ResearchRow key={log.id} log={log} onOpen={() => setEditing(log)} />)}
      </SectionCard>
      <FadeOut>
        {editing && (
          <ResearchDialog
            log={editing === 'new' ? undefined : editing}
            about={personId}
            onClose={() => setEditing(null)}
          />
        )}
      </FadeOut>
    </>
  )
}
