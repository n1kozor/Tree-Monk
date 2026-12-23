import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { IconTile } from '@/components/ui/icon-tile'
import { cn } from '@/lib/utils'

/** Nothing to show here: what is missing, and what to do about it. */
export function EmptyState({
  icon,
  title,
  note,
  children,
  className
}: {
  icon: LucideIcon
  title: ReactNode
  note?: ReactNode
  /** Buttons that lead out of the emptiness. */
  children?: ReactNode
  className?: string
}): JSX.Element {
  return (
    <div className={cn('flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center', className)}>
      <IconTile icon={icon} tone="quiet" className="h-14 w-14 rounded-2xl [&>svg]:h-6 [&>svg]:w-6" />
      <div className="max-w-sm space-y-1">
        <p className="text-sm font-semibold">{title}</p>
        {note && <p className="text-[13px] leading-5 text-muted-foreground">{note}</p>}
      </div>
      {children && <div className="flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  )
}
