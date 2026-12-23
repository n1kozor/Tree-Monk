import { Fragment } from 'react'
import { Dot } from '@/components/charts/ChartTip'
import { cn } from '@/lib/utils'

export interface RangeRow {
  key: string | number
  label: string
  /** The stretch drawn as a bar. */
  band: readonly [number, number] | null
  /** The marks on it. */
  dots: readonly { value: number; color: string }[]
  /** One per head. */
  cells: readonly string[]
}

/** Two marks in one place share it, half each. */
function inkOf(value: number, dots: RangeRow['dots']): string {
  const [first, second] = dots.filter((d) => d.value === value)
  return second ? `linear-gradient(90deg, ${first.color} 50%, ${second.color} 50%)` : first.color
}

/**
 * Where on one shared scale each row lies: how old people grew, or married, from
 * one generation to the next. The numbers stand beside it.
 */
export function RangeTable({
  rows,
  heads,
  ticks,
  onOpen
}: {
  rows: readonly RangeRow[]
  /** The columns on the right; a colour ties one to its dots. */
  heads: readonly { label: string; color?: string }[]
  /** The scale goes from the first of them to the last. */
  ticks: readonly number[]
  onOpen?: (index: number) => void
}): JSX.Element {
  const from = ticks[0]
  const to = ticks[ticks.length - 1]
  const at = (value: number): string => `${((value - from) / (to - from)) * 100}%`
  return (
    <div
      className="grid items-center gap-x-4 text-[13px]"
      style={{ gridTemplateColumns: `auto minmax(6rem,1fr) repeat(${heads.length},auto)` }}
    >
      <span className="contents text-xs text-muted-foreground">
        <span />
        <span />
        {heads.map((h) => (
          <span key={h.label} className="flex h-6 items-center justify-end gap-1.5">
            {h.color && <Dot color={h.color} />}
            {h.label}
          </span>
        ))}
      </span>
      {rows.map((row, i) => {
        const inner = (
          <>
            <span className="text-left tabular-nums text-muted-foreground">{row.label}</span>
            <span className="relative h-8">
              {ticks.map((tick) => (
                <span key={tick} className="absolute inset-y-0 border-l border-border/60" style={{ left: at(tick) }} />
              ))}
              {row.band && (
                <span
                  className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full"
                  style={{
                    left: at(row.band[0]),
                    width: `${((row.band[1] - row.band[0]) / (to - from)) * 100}%`,
                    background: 'hsl(var(--chart) / 0.25)'
                  }}
                />
              )}
              {row.dots.map((dot) => (
                <span
                  key={dot.color}
                  className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card"
                  style={{ left: at(dot.value), background: inkOf(dot.value, row.dots) }}
                />
              ))}
            </span>
            {row.cells.map((cell, c) => (
              <span
                key={heads[c].label}
                className={cn('text-right tabular-nums', c === heads.length - 1 && 'text-muted-foreground')}
              >
                {cell}
              </span>
            ))}
          </>
        )
        const line = 'col-span-full -mx-2 grid grid-cols-subgrid items-center rounded-lg px-2'
        return onOpen ? (
          <button
            key={row.key}
            type="button"
            onClick={() => onOpen(i)}
            className={cn(line, 'transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
          >
            {inner}
          </button>
        ) : (
          <div key={row.key} className={line}>
            {inner}
          </div>
        )
      })}
      <Fragment>
        <span />
        <span className="relative h-5 text-[11px] text-muted-foreground" aria-hidden="true">
          {ticks.map((tick) => (
            <span key={tick} className="absolute top-0.5 -translate-x-1/2 tabular-nums" style={{ left: at(tick) }}>
              {tick}
            </span>
          ))}
        </span>
      </Fragment>
    </div>
  )
}
