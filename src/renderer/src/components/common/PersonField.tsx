import { useState, type ReactNode } from 'react'
import { UserRound } from 'lucide-react'
import { ExistingPersonPicker } from '@/components/common/ExistingPersonPicker'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { FieldButton } from '@/components/ui/field-button'
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn, fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

/** The list of people under the button that asks for one. */
export function PersonPopover({
  value,
  onPick,
  excludeIds,
  footer,
  children
}: {
  value?: string
  onPick: (id: string) => void
  excludeIds?: Set<string>
  /** Under the list; a click on it closes the list, too. */
  footer?: ReactNode
  /** The button. */
  children: ReactNode
}): JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <Popover modal open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-[23rem] max-w-[calc(100vw-1rem)] overflow-hidden">
        <div className="p-2">
          <ExistingPersonPicker
            value={value}
            excludeIds={excludeIds}
            className="max-h-80"
            onPick={(p) => {
              setOpen(false)
              onPick(p.id)
            }}
          />
        </div>
        {footer && (
          <div className="border-t border-border/60 p-1.5">
            <PopoverClose asChild>{footer}</PopoverClose>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** The person something is about, as one of the controls of a toolbar or a form. */
export function PersonField({
  value,
  onChange,
  label,
  excludeIds,
  floating,
  className,
  'data-testid': testId
}: {
  value?: string
  onChange: (id: string) => void
  /** Who is asked for: the tooltip, and what it says while nobody is chosen. */
  label: string
  excludeIds?: Set<string>
  floating?: boolean
  className?: string
  'data-testid'?: string
}): JSX.Element {
  const person = useAppStore((s) => (value ? s.peopleById.get(value) : undefined))
  const name = person && fullName(person)
  return (
    <PersonPopover value={value} onPick={onChange} excludeIds={excludeIds}>
      <FieldButton
        floating={floating}
        title={label}
        aria-label={name ? `${label}: ${name}` : label}
        data-testid={testId}
        icon={
          person ? (
            <PersonAvatar personId={person.id} name={name!} sex={person.sex} className="-ml-1 h-6 w-6" />
          ) : (
            <UserRound className={cn(!floating && 'text-muted-foreground')} />
          )
        }
        className={cn(
          'max-w-[15rem]',
          floating && 'group-data-[tight]/bar:max-w-[11rem]',
          !person && !floating && 'text-muted-foreground',
          className
        )}
      >
        {name ?? label}
      </FieldButton>
    </PersonPopover>
  )
}
