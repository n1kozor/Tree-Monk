import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ChartTip, type ChartSeries } from '@/components/charts/ChartTip'
import { useSize } from '@/hooks/useSize'
import { labelEvery, multiples, roundStep, yearLabels } from '@/lib/chartScale'
import { cn, formatNumber } from '@/lib/utils'

/** One place on the axis: a decade, a month, an age. */
export interface ChartColumn {
  key: string | number
  /** Under the axis. */
  label: string
  /** In full, for the tip and for screen readers. */
  title: string
  /** One number per series. */
  values: readonly number[]
}

/** Room for the labels under the plot. */
const AXIS = 22
/** Room for the numbers left of the plot. */
const SCALE = 30
/** Room for a number on top of a column. */
const NUMBER = 18
/** Up to this many columns carry their number themselves; more need a scale. */
const FEW = 14
const WIDEST = 46
/** The least distance between two years under the axis. */
const YEAR_ROOM = 42
/** About how wide a letter under the axis is. */
const LETTER = 6.2

/**
 * Counts side by side. A second series hangs down from the same line, in the same
 * scale. `time` says that the columns are years: they are labelled where they
 * begin, and only as often as there is room. The chart is as tall as the box it
 * stands in, and no lower than `height`.
 */
export function ColumnChart({
  columns,
  series,
  label,
  time = false,
  height = 176,
  onOpen
}: {
  columns: readonly ChartColumn[]
  series: readonly [ChartSeries] | readonly [ChartSeries, ChartSeries]
  /** What the chart shows, for screen readers. */
  label: string
  time?: boolean
  height?: number
  onOpen?: (column: number, series: number) => void
}): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const { width, height: tall } = useSize(box)
  const plot = Math.max(0, tall - AXIS)
  const [at, setAt] = useState<number | null>(null)

  const few = columns.length <= FEW
  const left = few ? 0 : SCALE
  const slot = Math.max(0, width - left) / columns.length
  const bar = Math.min(WIDEST, Math.max(2, slot - Math.max(2, slot * 0.24)))

  const most = (side: number): number => Math.max(0, ...columns.map((c) => c.values[side] ?? 0))
  const [up, down] = [most(0), most(1)]
  const step = roundStep(Math.max(up, down), 4)
  // A scale ends on a round number; without one the columns use all of the room.
  const top = few ? up : Math.ceil(up / step) * step
  const bottom = few ? down : Math.ceil(down / step) * step
  const spare = few ? NUMBER * (down ? 2 : 1) : 0
  const unit = Math.max(0, plot - spare) / Math.max(1, top + bottom)
  const base = Math.round(top * unit) + (few ? NUMBER : 0)

  const years = useMemo(
    () => (time ? yearLabels(columns.map((c) => Number(c.label)), slot, YEAR_ROOM) : null),
    [time, columns, slot]
  )
  const every = useMemo(() => labelEvery(columns.map((c) => c.label.length * LETTER), slot), [columns, slot])

  /** Tab goes to the first column, the arrow keys along them. */
  const first = columns.findIndex((c) => c.values.some((n) => n > 0))
  const walk = (e: KeyboardEvent): void => {
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!by) return
    e.preventDefault()
    const buttons = [...(box.current?.querySelectorAll('button') ?? [])]
    const next = buttons.indexOf(document.activeElement as HTMLButtonElement) + by
    buttons[(next + buttons.length) % buttons.length]?.focus()
  }

  const bars = (column: ChartColumn, i: number): JSX.Element[] =>
    series.map((s, side) => {
      const n = column.values[side] ?? 0
      const half = side ? { top: base, bottom: 0 } : { top: 0, height: base }
      const inner = <Bar count={n} size={n ? Math.max(3, n * unit) : 0} width={bar} color={s.color} hangs={side === 1} numbered={few} />
      return onOpen && n > 0 ? (
        <button
          key={s.label}
          type="button"
          tabIndex={i === first && !(side && column.values[0]) ? 0 : -1}
          aria-label={`${column.title}, ${s.label}: ${formatNumber(n)}`}
          onClick={() => onOpen(i, side)}
          onFocus={() => setAt(i)}
          onBlur={() => setAt(null)}
          className="absolute inset-x-0 cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={half}
        >
          {inner}
        </button>
      ) : (
        <div key={s.label} className="absolute inset-x-0" style={half}>
          {inner}
        </div>
      )
    })

  const hovered = at == null ? null : columns[at]
  return (
    <div ref={box} className="relative h-full" style={{ minHeight: height + AXIS }}>
      <div role="group" aria-label={label} className="absolute inset-0" onKeyDown={walk} onPointerLeave={() => setAt(null)}>
        <div className="relative" style={{ height: plot }}>
          {!few &&
            multiples(-bottom, top, step).map((n) => (
              <div
                key={n}
                className="absolute right-0 border-t border-border/60 text-[11px] leading-none text-muted-foreground"
                style={{ top: base - n * unit, left }}
              >
                <span className="absolute right-full -translate-y-1/2 pr-2 tabular-nums">{formatNumber(Math.abs(n))}</span>
              </div>
            ))}
          {columns.map((column, i) => (
            <div
              key={column.key}
              className={cn('absolute inset-y-0 rounded-md', at === i && 'bg-foreground/[0.05]')}
              style={{ left: left + i * slot, width: slot }}
              onPointerEnter={() => setAt(i)}
            >
              {bars(column, i)}
            </div>
          ))}
          <div className="pointer-events-none absolute right-0 border-t border-foreground/40" style={{ top: base, left }} />
        </div>

        <div className="relative mt-1.5 h-4 text-[11px] leading-4 text-muted-foreground" aria-hidden="true">
          {columns.map((c, i) =>
            years ? (
              years.has(Number(c.label)) && (
                <span key={c.key} className="absolute -translate-x-1/2 tabular-nums" style={{ left: left + i * slot }}>
                  {c.label}
                </span>
              )
            ) : (
              i % every === 0 && (
                <span
                  key={c.key}
                  className="absolute -translate-x-1/2 truncate text-center"
                  style={{ left: left + (i + 0.5) * slot, maxWidth: every * slot + LETTER }}
                >
                  {c.label}
                </span>
              )
            )
          )}
        </div>

        {hovered && at != null && (
          <ChartTip
            x={left + (at + 0.5) * slot}
            y={base - (hovered.values[0] ?? 0) * unit - (few ? NUMBER : 0)}
            width={width}
            title={hovered.title}
            lines={series.map((s, side) => ({
              color: s.color,
              label: s.label,
              value: formatNumber(hovered.values[side] ?? 0)
            }))}
          />
        )}
      </div>
    </div>
  )
}

/** One column: stands on the line, or hangs from it. */
function Bar({
  count,
  size,
  width,
  color,
  hangs,
  numbered
}: {
  count: number
  size: number
  width: number
  color: string
  hangs: boolean
  numbered: boolean
}): JSX.Element {
  const round = Math.min(4, width / 2)
  return (
    <>
      <span
        className={cn('tm-grow-y absolute left-1/2 -translate-x-1/2', hangs ? 'top-0 origin-top' : 'bottom-0 origin-bottom')}
        style={{
          width,
          height: size,
          background: color,
          borderRadius: hangs ? `0 0 ${round}px ${round}px` : `${round}px ${round}px 0 0`
        }}
      />
      {numbered && count > 0 && (
        <span
          className="absolute inset-x-0 text-center text-[11px] leading-none tabular-nums text-foreground"
          style={hangs ? { top: size + 5 } : { bottom: size + 5 }}
        >
          {formatNumber(count)}
        </span>
      )}
    </>
  )
}
