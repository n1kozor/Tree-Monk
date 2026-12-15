import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface SegmentedOption<T extends string | number> {
  value: T
  label: ReactNode
  icon?: ReactNode
  /** Tooltip; also the accessible name when the label is visually hidden. */
  title?: string
  /** Replaces the tone's selected style for this one option (e.g. a status colour). */
  activeClassName?: string
  testId?: string
}

/**
 * One connected row of mutually exclusive choices — the app's single segmented control.
 *
 * - `tone="solid"` (default): the filter look of page toolbars; the selected option is filled with the primary colour.
 * - `tone="raised"`: the settings look of panels and dialogs; the selected option is a raised card.
 * - `size="sm"` + `fill`: the compact variant for narrow side panels, options share the full width.
 */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  tone = 'solid',
  size = 'md',
  fill = false,
  className,
  'aria-label': ariaLabel
}: {
  value: T
  options: SegmentedOption<T>[]
  onChange: (value: T) => void
  tone?: 'solid' | 'raised'
  size?: 'sm' | 'md'
  fill?: boolean
  className?: string
  'aria-label'?: string
}): JSX.Element {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'items-center gap-0.5 rounded-lg p-0.5',
        fill ? 'flex w-full' : 'inline-flex',
        tone === 'solid' ? 'border border-border bg-card' : 'bg-muted/50',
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
            title={o.title}
            data-testid={o.testId}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors',
              size === 'sm' ? 'px-1.5 py-1 text-[11px]' : 'px-3 py-1 text-xs',
              fill && 'min-w-0 flex-1',
              active
                ? o.activeClassName ??
                    (tone === 'solid'
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'bg-card text-foreground shadow-sm ring-1 ring-primary/20')
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {o.icon}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
