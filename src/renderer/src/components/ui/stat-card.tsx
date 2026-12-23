import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Card, CardButton } from '@/components/ui/card'
import { IconTile, type Tone } from '@/components/ui/icon-tile'
import { cn } from '@/lib/utils'

/** One number, what it counts, and a line that puts it in proportion. */
export function StatCard({
  icon,
  tone,
  label,
  value,
  note,
  onClick,
  className
}: {
  icon: LucideIcon
  tone?: Tone
  label: ReactNode
  value: ReactNode
  /** Without anything to say `false` keeps its place: the rows of cards are equally tall. */
  note?: ReactNode
  onClick?: () => void
  className?: string
}): JSX.Element {
  const inner = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] leading-5 text-muted-foreground">{label}</span>
        <span className="block truncate text-[26px] font-semibold leading-9 tracking-tight">{value}</span>
        {note !== undefined && (
          <span className="block min-h-4 truncate text-xs leading-4 text-muted-foreground">{note}</span>
        )}
      </span>
      <IconTile icon={icon} tone={tone} size="lg" />
    </>
  )
  const box = cn('flex items-start gap-3 px-5 py-4', className)
  return onClick ? (
    <CardButton onClick={onClick} className={box}>
      {inner}
    </CardButton>
  ) : (
    <Card className={box}>{inner}</Card>
  )
}
