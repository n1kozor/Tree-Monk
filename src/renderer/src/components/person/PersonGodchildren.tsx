import { HeartHandshake } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PersonChip } from '@/components/common/PersonChip'
import { SectionCard } from '@/components/ui/card'
import { usePersonData } from '@/hooks/usePersonData'
import { useAppStore } from '@/store/useAppStore'

/** Whose godparent somebody is; it is written down at the christening of the child. */
export function PersonGodchildren({ personId }: { personId: string }): JSX.Element | null {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const selectPerson = useAppStore((s) => s.selectPerson)
  const ids = usePersonData<string[]>(() => window.api.godparents.godchildren(personId), [], personId)
  const children = ids.flatMap((id) => peopleById.get(id) ?? [])
  if (!children.length) return null
  return (
    <SectionCard icon={HeartHandshake} title={t('godparents.godchildren')} bodyClassName="flex flex-wrap gap-1.5">
      {children.map((child) => (
        <PersonChip key={child.id} person={child} onOpen={() => selectPerson(child.id)} />
      ))}
    </SectionCard>
  )
}
