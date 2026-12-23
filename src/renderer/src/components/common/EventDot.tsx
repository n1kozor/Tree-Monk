import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/** The sign of something that happened, in a circle of its colour. It covers a line
 *  that runs behind it. */
export function EventDot({
  icon: Icon,
  color,
  className
}: {
  icon: LucideIcon
  color: string
  className?: string
}): JSX.Element {
  return (
    <span
      className={cn(
        'grid h-7 w-7 shrink-0 place-items-center rounded-full bg-card [&>svg]:h-4 [&>svg]:w-4',
        className
      )}
      style={{ color, backgroundImage: `linear-gradient(${color}28, ${color}28)` }}
    >
      <Icon />
    </span>
  )
}
