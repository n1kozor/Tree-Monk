import * as React from 'react'
import { cn } from '@/lib/utils'

/** A line of a list that opens something; quiet until the pointer is on it. */
export const ListRow = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(
  ({ className, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[13px] transition-colors hover:bg-foreground/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
      {...props}
    />
  )
)
ListRow.displayName = 'ListRow'
