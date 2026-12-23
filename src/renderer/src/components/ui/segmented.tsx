import type { ReactNode } from 'react'
import { cn, formatNumber } from '@/lib/utils'

export interface SegmentedOption<T extends string | number> {
  value: T
  label: ReactNode
  icon?: ReactNode
  /** How many there are of it. */
  count?: number
  /** Tooltip; also the accessible name when the label is visually hidden. */
  title?: string
  disabled?: boolean
  testId?: string
}

/**
 * One connected row of mutually exclusive choices — the app's single segmented
 * control. `size="sm"` is for side panels and card headers; with `fill` the
 * options share the full width.
 */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  size = 'md',
  fill = false,
  floating = false,
  className,
  'aria-label': ariaLabel
}: {
  value: T
  options: SegmentedOption<T>[]
  onChange: (value: T) => void
  size?: 'sm' | 'md'
  fill?: boolean
  /** Over a drawing: in glass, like the other tools there. */
  floating?: boolean
  className?: string
  'aria-label'?: string
}): JSX.Element {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'items-center gap-0.5 p-[3px]',
        floating ? 'glass-subtle' : 'flex-wrap border border-border bg-card',
        size === 'sm' ? 'min-h-8 rounded-lg' : 'min-h-9 rounded-xl',
        fill ? 'flex w-full' : 'inline-flex',
        className
      )}
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={o.disabled}
            title={o.title ?? (floating && typeof o.label === 'string' ? o.label : undefined)}
            data-testid={o.testId}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex items-center justify-center gap-1.5 whitespace-nowrap font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40',
              size === 'sm' ? 'h-6 rounded-md px-2 text-xs' : 'h-7 rounded-[9px] px-3 text-[13px]',
              floating && 'px-2.5 [&>svg]:h-4 [&>svg]:w-4',
              fill && 'min-w-0 flex-auto',
              active ? 'tm-chosen' : 'text-muted-foreground enabled:hover:bg-secondary/60 enabled:hover:text-foreground'
            )}
          >
            {o.icon}
            {floating && o.icon && !active ? (
              // In a bar that got too narrow, only the chosen one keeps its words.
              <span className="group-data-[tight]/bar:hidden">{o.label}</span>
            ) : (
              o.label
            )}
            {o.count != null && <span className="tabular-nums opacity-60">{formatNumber(o.count)}</span>}
          </button>
        )
      })}
    </div>
  )
}
