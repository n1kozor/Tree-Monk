import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

const PART =
  'flex h-full min-w-0 items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** One of several things to look at, in a row under the toolbar. */
export function Chip({
  chosen,
  onClick,
  onRemove,
  removeLabel,
  title,
  children
}: {
  chosen: boolean
  onClick: () => void
  onRemove?: () => void
  removeLabel?: string
  title?: string
  children: ReactNode
}): JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex h-8 max-w-full items-center rounded-lg border text-[13px] font-medium transition-colors',
        chosen ? 'tm-chosen border-transparent' : 'border-border/60 bg-card hover:bg-accent/60'
      )}
    >
      <button
        type="button"
        aria-pressed={chosen}
        title={title}
        onClick={onClick}
        className={cn(PART, 'gap-1.5 pl-2.5 [&>svg]:h-3.5 [&>svg]:w-3.5 [&>svg]:shrink-0', onRemove ? 'pr-1' : 'pr-2.5')}
      >
        {children}
      </button>
      {onRemove && (
        <button
          type="button"
          title={removeLabel}
          aria-label={removeLabel}
          onClick={onRemove}
          className="mr-1 grid h-5 w-5 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </span>
  )
}
