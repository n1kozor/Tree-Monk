import { Fragment, type CSSProperties, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { FieldButton } from '@/components/ui/field-button'
import { cn } from '@/lib/utils'

export interface SelectOption<T extends string> {
  value: T
  label: string
  /** Heading of the options that follow each other with the same one. */
  group?: string
  style?: CSSProperties
}

/** One choice out of a list, in the look of the other controls of a toolbar. In a
 *  form give it `className="w-full"`. */
export function Select<T extends string>({
  value,
  options,
  onChange,
  icon,
  label,
  align = 'start',
  disabled,
  className,
  'data-testid': testId
}: {
  value: T
  options: readonly SelectOption<T>[]
  onChange: (value: T) => void
  icon?: ReactNode
  /** What is being chosen, for screen readers and as the tooltip. */
  label: string
  align?: 'start' | 'end'
  disabled?: boolean
  className?: string
  'data-testid'?: string
}): JSX.Element {
  const current = options.find((o) => o.value === value)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <FieldButton
          icon={icon}
          title={label}
          aria-label={`${label}: ${current?.label ?? ''}`}
          disabled={disabled}
          data-testid={testId}
          data-value={value}
          className={className}
          style={current?.style}
        >
          {current?.label ?? label}
        </FieldButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        className="max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] min-w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto"
      >
        {options.map((o, i) => (
          <Fragment key={o.value}>
            {o.group && o.group !== options[i - 1]?.group && <DropdownMenuLabel>{o.group}</DropdownMenuLabel>}
            <DropdownMenuItem
              role="menuitemradio"
              aria-checked={o.value === value}
              data-value={o.value}
              onSelect={() => onChange(o.value)}
              className={cn('justify-between gap-6', o.value === value && 'font-medium text-primary focus:text-primary')}
              style={o.style}
            >
              {o.label}
              <Check className={cn('h-4 w-4', o.value !== value && 'invisible')} />
            </DropdownMenuItem>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
