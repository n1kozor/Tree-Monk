import * as React from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * The button behind every list and filter: as tall and as round as an input, so
 * a row of them lines up. `chosen` marks one that is changing what the page shows.
 */
export const FieldButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    icon?: React.ReactNode
    chosen?: boolean
    /** Over a drawing: in glass, like the other tools there. */
    floating?: boolean
  }
>(({ className, icon, chosen, floating, children, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    className={cn(
      'inline-flex h-9 max-w-full items-center gap-2 whitespace-nowrap rounded-xl border px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0',
      chosen
        ? 'tm-chosen border-primary/40'
        : cn(
            'text-foreground hover:border-foreground/25 data-[state=open]:border-foreground/25',
            floating ? 'glass-subtle' : 'border-border bg-card'
          ),
      className
    )}
    {...props}
  >
    {icon}
    <span className="min-w-0 flex-1 truncate text-left">{children}</span>
    <ChevronDown className="opacity-50" />
  </button>
))
FieldButton.displayName = 'FieldButton'
