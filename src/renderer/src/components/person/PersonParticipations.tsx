import { Drama } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Participation } from '@shared/types'
import { PersonChip } from '@/components/common/PersonChip'
import { Badge } from '@/components/ui/badge'
import { SectionCard } from '@/components/ui/card'
import { useDateFormat } from '@/hooks/useDateFormat'
import { usePersonData } from '@/hooks/usePersonData'
import { eventTypeName } from '@/lib/eventType'
import { useAppStore } from '@/store/useAppStore'

/** In whose life somebody had a part, and as what: the midwife of one, the priest of
 *  another. Written down at the event itself. */
export function PersonParticipations({ personId }: { personId: string }): JSX.Element | null {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  const peopleById = useAppStore((s) => s.peopleById)
  const families = useAppStore((s) => s.families)
  const selectPerson = useAppStore((s) => s.selectPerson)
  const parts = usePersonData<Participation[]>(
    () => window.api.eventParticipants.forPerson(personId),
    [],
    personId
  )
  if (!parts.length) return null
  return (
    <SectionCard
      icon={Drama}
      title={t('participants.participationsTitle')}
      bodyClassName="divide-y divide-border/60"
    >
      {parts.map(({ eventId, ownerType, ownerId, role, type, date, place }) => {
        const couple = ownerType === 'family' ? families.find((f) => f.id === ownerId) : undefined
        const owners = [couple?.husbandId, couple?.wifeId, ownerId].flatMap((id) => (id && peopleById.get(id)) || [])
        return (
          <div key={eventId} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1 basis-48">
              <p className="flex items-center gap-2 text-[13px] font-medium">
                {eventTypeName(t, type)}
                {role && <Badge tone="brand">{role}</Badge>}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {[formatDate(date), place].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {owners.map((person) => (
                <PersonChip key={person.id} person={person} onOpen={() => selectPerson(person.id)} />
              ))}
            </div>
          </div>
        )
      })}
    </SectionCard>
  )
}
