import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Person } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { cn, fullName, lifeYears } from '@/lib/utils'

export const CHIP = 'inline-flex h-9 max-w-full items-center gap-2 rounded-xl border pl-1.5 text-[13px]'

/** Face, name and years, as they stand on a chip. */
export function ChipFace({ person }: { person: Person }): JSX.Element {
  const { t } = useTranslation()
  return (
    <>
      <PersonAvatar personId={person.id} name={fullName(person)} sex={person.sex} className="h-6 w-6 shrink-0" />
      <span className="truncate font-medium">{fullName(person) || t('common.unknown')}</span>
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{lifeYears(person)}</span>
    </>
  )
}

/** Somebody something belongs to. */
export function PersonChip({
  person,
  onOpen,
  onRemove,
  className,
  children
}: {
  person: Person
  onOpen?: () => void
  /** Takes them off here; nothing happens to the person. */
  onRemove?: () => void
  className?: string
  /** What they are here. */
  children?: ReactNode
}): JSX.Element {
  const { t } = useTranslation()
  return (
    <span className={cn(CHIP, 'border-border bg-card pr-1.5', className)}>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className="flex min-w-0 items-center gap-2 rounded-lg hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChipFace person={person} />
        </button>
      ) : (
        <ChipFace person={person} />
      )}
      {children}
      {onRemove && (
        <button
          type="button"
          title={t('attach.remove')}
          aria-label={`${t('attach.remove')}: ${fullName(person)}`}
          onClick={onRemove}
          className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </span>
  )
}
