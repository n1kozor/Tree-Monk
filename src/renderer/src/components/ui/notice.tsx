import type { ReactNode } from 'react'
import { CircleX, Info, TriangleAlert, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

const LOOKS = {
  /** Something to consider before going on. */
  warning: { icon: TriangleAlert, look: 'bg-amber-500/[0.13] text-amber-900 dark:text-amber-200' },
  info: { icon: Info, look: 'bg-foreground/[0.05] text-muted-foreground' },
  /** Something did not work. */
  error: { icon: CircleX, look: 'bg-destructive/[0.1] text-destructive' }
}

/** A remark that must not be overlooked, where it matters. */
export function Notice({
  kind = 'warning',
  icon,
  className,
  children
}: {
  kind?: keyof typeof LOOKS
  icon?: LucideIcon
  className?: string
  children: ReactNode
}): JSX.Element {
  const { look } = LOOKS[kind]
  const Icon = icon ?? LOOKS[kind].icon
  return (
    <div className={cn('flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px] leading-5', look, className)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
