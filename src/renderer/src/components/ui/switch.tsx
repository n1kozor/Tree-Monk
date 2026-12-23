import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  'aria-label'?: string
  'data-testid'?: string
}

export function Switch({ checked, onChange, ...rest }: SwitchProps): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50',
        checked ? 'bg-primary' : 'bg-muted-foreground/30'
      )}
      {...rest}
    >
      <span
        className={cn(
          'absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform',
          checked && 'translate-x-4'
        )}
      />
    </button>
  )
}

/** Something to turn on or off, in words; the whole row takes the click. */
export function SwitchRow({
  label,
  note,
  className,
  ...rest
}: SwitchProps & { label: ReactNode; note?: ReactNode; className?: string }): JSX.Element {
  return (
    <label className={cn('flex cursor-pointer items-center justify-between gap-4 text-[13px]', className)}>
      <span className="min-w-0">
        {label}
        {note && <span className="block text-xs leading-4 text-muted-foreground">{note}</span>}
      </span>
      <Switch {...rest} />
    </label>
  )
}
