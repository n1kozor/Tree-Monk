import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Person } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { cn, fullName, lifeYears } from '@/lib/utils'

/** Somebody in a list of people: face, name and years. */
export function PersonRow({
  person,
  note,
  onOpen,
  children,
  className
}: {
  person: Person
  /** Before the years: what they are here. */
  note?: string | false | null
  onOpen: () => void
  /** On the right; buttons may be among it. */
  children?: ReactNode
  className?: string
}): JSX.Element {
  const { t } = useTranslation()
  return (
    <div
      className={cn(
        'group/row flex items-center gap-1 rounded-lg pr-2 transition-colors hover:bg-foreground/[0.05]',
        className
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1.5 pl-3 text-left text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <PersonAvatar personId={person.id} name={fullName(person)} sex={person.sex} className="h-9 w-9 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium leading-5">{fullName(person) || t('common.unknown')}</span>
          <span className="block truncate text-xs leading-4 text-muted-foreground">
            {[note, lifeYears(person)].filter(Boolean).join(' · ') || '—'}
          </span>
        </span>
      </button>
      {children}
    </div>
  )
}
