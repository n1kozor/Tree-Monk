import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { Briefcase, MapPin } from 'lucide-react'
import type { Person } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { CardButton } from '@/components/ui/card'
import { fullName, lifeYears, yearOf } from '@/lib/utils'

/** Where only the christening is known its year stands in, amber and with a ~, so
 *  that nobody takes it for the year of birth. */
function LifeYears({ person }: { person: Person }): JSX.Element {
  const { t } = useTranslation()
  const years = lifeYears(person)
  const christening = !yearOf(person.birthDate) && yearOf(person.christeningDate)
  if (!christening) return <>{years || '—'}</>
  const [before, after] = years.split(christening, 2)
  return (
    <>
      {before}
      <span className="text-amber-700 dark:text-amber-400" title={t('people.christeningYear')}>
        ~{christening}
      </span>
      {after}
    </>
  )
}

/** Somebody in a list of people. */
export const PersonCard = memo(function PersonCard({
  person,
  onOpen
}: {
  person: Person
  onOpen: (id: string) => void
}): JSX.Element {
  const place = person.birthPlace || person.deathPlace
  const detail = place || person.occupation
  const Icon = place ? MapPin : Briefcase
  const name = fullName(person)
  return (
    <CardButton onClick={() => onOpen(person.id)} className="flex h-[76px] w-full items-center gap-3 px-3.5">
      <PersonAvatar personId={person.id} name={name} sex={person.sex} className="h-12 w-12 text-base" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold leading-5">{name}</span>
        <span className="block truncate text-xs leading-4 tabular-nums text-muted-foreground">
          <LifeYears person={person} />
        </span>
        {detail && (
          <span className="flex items-center gap-1 text-xs leading-4 text-muted-foreground" title={detail}>
            <Icon className="h-3 w-3 shrink-0 opacity-70" />
            <span className="truncate">{detail}</span>
          </span>
        )}
      </span>
    </CardButton>
  )
})
