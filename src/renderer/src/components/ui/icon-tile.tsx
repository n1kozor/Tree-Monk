import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/** What the colour of a tile stands for, the same on every page. */
export type Tone = 'brand' | 'family' | 'time' | 'line' | 'danger' | 'quiet'

export const TONES: Record<Tone, string> = {
  /** People, and everything without a colour of its own. */
  brand: 'bg-primary/[0.13] text-primary',
  family: 'bg-rose-500/[0.12] text-rose-600 dark:text-rose-400',
  time: 'bg-amber-500/[0.15] text-amber-700 dark:text-amber-400',
  /** Descent: generations and ancestors. */
  line: 'bg-violet-500/[0.12] text-violet-600 dark:text-violet-400',
  /** What cannot be undone. */
  danger: 'bg-destructive/[0.12] text-destructive',
  quiet: 'bg-secondary text-muted-foreground dark:bg-foreground/[0.09]'
}

const SIZES = {
  sm: 'h-7 w-7 rounded-lg [&>svg]:h-[15px] [&>svg]:w-[15px]',
  md: 'h-9 w-9 rounded-xl [&>svg]:h-[18px] [&>svg]:w-[18px]',
  lg: 'h-10 w-10 rounded-xl [&>svg]:h-5 [&>svg]:w-5'
}

/** The tinted square an icon stands in. */
export function IconTile({
  icon: Icon,
  tone = 'brand',
  size = 'md',
  className,
  children
}: {
  icon?: LucideIcon
  tone?: Tone
  size?: keyof typeof SIZES
  className?: string
  /** A sign of another kind, in place of the icon. */
  children?: ReactNode
}): JSX.Element {
  return (
    <span className={cn('grid shrink-0 place-items-center', SIZES[size], TONES[tone], className)}>
      {Icon ? <Icon /> : children}
    </span>
  )
}
