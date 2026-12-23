import { cn } from '@/lib/utils'

export interface TipLine {
  /** The colour the chart draws it in. */
  color?: string
  label: string
  value: string
}

/** How close to the edge a tip may stand centred over its mark. */
const HALF = 96

/** What the pointer is on. Stands above the point `x`,`y` of the chart's own box,
 *  which must be `relative` and `width` wide. */
export function ChartTip({
  x,
  y,
  width,
  title,
  lines
}: {
  x: number
  y: number
  width: number
  title: string
  lines: readonly TipLine[]
}): JSX.Element {
  const side = x < HALF ? 'left' : x > width - HALF ? 'right' : 'middle'
  return (
    <div
      role="presentation"
      className={cn(
        'glass-strong pointer-events-none absolute z-20 whitespace-nowrap rounded-xl px-3 py-2 text-xs',
        side === 'middle' && '-translate-x-1/2'
      )}
      style={{
        bottom: `calc(100% - ${y - 8}px)`,
        ...(side === 'right' ? { right: Math.max(0, width - x - 16) } : { left: side === 'left' ? Math.max(0, x - 16) : x })
      }}
    >
      <p className="font-semibold first-letter:uppercase">{title}</p>
      {lines.map((line) => (
        <p key={line.label} className="mt-1 flex items-center gap-2 text-muted-foreground">
          {line.color && <Dot color={line.color} />}
          {line.label}
          <span className="ml-auto pl-3 font-semibold tabular-nums text-foreground">{line.value}</span>
        </p>
      ))}
    </div>
  )
}

/** The colour of a series, next to its name. */
export function Dot({ color, className }: { color: string; className?: string }): JSX.Element {
  return <span className={cn('h-2 w-2 shrink-0 rounded-full', className)} style={{ background: color }} />
}

export interface ChartSeries {
  label: string
  /** A CSS colour, one of the --chart ones. */
  color: string
}

export function ChartLegend({ series }: { series: readonly ChartSeries[] }): JSX.Element {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {series.map((s) => (
        <li key={s.label} className="flex items-center gap-1.5">
          <Dot color={s.color} />
          {s.label}
        </li>
      ))}
    </ul>
  )
}
