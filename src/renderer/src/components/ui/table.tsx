import type { HTMLAttributes, ReactNode, Ref, TdHTMLAttributes } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'

/** A table in a card of its own, for a <PageFill>: the rows scroll in the card and
 *  the head stays in view. `after` is what comes under the last row. */
export function TableCard({
  scrollerRef,
  after,
  className,
  ...props
}: HTMLAttributes<HTMLTableElement> & { scrollerRef?: Ref<HTMLDivElement>; after?: ReactNode }): JSX.Element {
  return (
    <Card className="flex min-h-0 flex-col overflow-hidden">
      <div ref={scrollerRef} className="min-h-0 overflow-auto">
        <table
          className={cn(
            'w-full border-separate border-spacing-0 text-left text-[13px] [&_tbody>tr:last-child>td]:border-b-0',
            className
          )}
          {...props}
        />
        {after}
      </div>
    </Card>
  )
}

export function Th({
  sorted,
  onSort,
  className,
  children
}: {
  /** Which way the table is sorted by this column, if it is. */
  sorted?: 'up' | 'down' | false
  onSort?: () => void
  className?: string
  children?: ReactNode
}): JSX.Element {
  const Arrow = sorted === 'up' ? ArrowUp : ArrowDown
  return (
    <th
      aria-sort={sorted ? (sorted === 'up' ? 'ascending' : 'descending') : undefined}
      className={cn(
        'sticky top-0 z-10 h-11 whitespace-nowrap border-b border-border bg-card px-3 text-xs font-semibold text-muted-foreground first:pl-5 last:pr-5',
        className
      )}
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          className={cn(
            'inline-flex items-center gap-1 rounded-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            sorted && 'text-primary hover:text-primary'
          )}
        >
          {children}
          <Arrow className={cn('h-3.5 w-3.5', !sorted && 'invisible')} />
        </button>
      ) : (
        children
      )}
    </th>
  )
}

/** A row that opens something, with the mouse or the keyboard. */
export function RowButton({
  chosen,
  onOpen,
  children,
  ...rest
}: {
  chosen?: boolean
  onOpen: () => void
  children: ReactNode
  'data-testid'?: string
}): JSX.Element {
  return (
    <tr
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) onOpen()
      }}
      className={cn(
        'cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        chosen ? 'bg-primary/10' : 'hover:bg-accent/50'
      )}
      {...rest}
    >
      {children}
    </tr>
  )
}

export function Td({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>): JSX.Element {
  return <td className={cn('border-b border-border/50 px-3 py-2 first:pl-5 last:pr-5', className)} {...props} />
}
