import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * One of several things to tick, for whatever is applied later or together: the
 * options of a dialog, the entries of a filter. What takes effect at once is a
 * <Switch>.
 */
export function Check({
  label,
  note,
  checked,
  onChange,
  disabled,
  className,
  'data-testid': testId
}: {
  label: ReactNode
  note?: ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  className?: string
  'data-testid'?: string
}): JSX.Element {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-2.5 text-[13px] leading-6',
        disabled && 'cursor-not-allowed opacity-50',
        className
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        data-testid={testId}
        className="mt-1 h-4 w-4 shrink-0 accent-primary"
      />
      <span className="min-w-0">
        <span className="block first-letter:uppercase">{label}</span>
        {note && <span className="block pb-1 text-xs leading-4 text-muted-foreground">{note}</span>}
      </span>
    </label>
  )
}
