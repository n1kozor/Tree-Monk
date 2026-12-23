import * as React from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

interface PickerButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** The mark or portrait in front of the name. */
  lead: React.ReactNode
  /** What the name is of: the family tree, the starting person. */
  caption: string
}

/** The pickers of the top bar: a name under what it stands for. */
export const PickerButton = React.forwardRef<HTMLButtonElement, PickerButtonProps>(
  ({ lead, caption, className, children, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      className={cn(
        'flex h-10 min-w-0 items-center gap-2.5 rounded-xl border border-border bg-card/70 pl-2 pr-2.5 text-left outline-none transition-colors hover:border-foreground/25 focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:border-foreground/25',
        className
      )}
      {...props}
    >
      {lead}
      <span className="min-w-0">
        <span className="block truncate text-[11px] leading-[14px] text-muted-foreground">{caption}</span>
        <span className="block truncate text-[13px] font-semibold leading-[17px]">{children}</span>
      </span>
      <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-muted-foreground/70" />
    </button>
  )
)
PickerButton.displayName = 'PickerButton'
