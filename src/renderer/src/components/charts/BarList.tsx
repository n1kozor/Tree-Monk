import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn, formatNumber } from '@/lib/utils'

export interface BarRow {
  key: string
  label: string
  /** After the label, in grey: years, a place. */
  note?: string
  value: number
  /** What `value` is a part of; the bar then shows the share of it. */
  of?: number
  /** Written instead of the value. */
  text?: ReactNode
}

const MORE = 50

/**
 * Names and numbers with a bar each: the longest is the largest — or, for parts of
 * a whole, a full one is complete. Long lists start with `first` rows.
 */
export function BarList({
  rows,
  color = 'hsl(var(--chart))',
  first = 10,
  onOpen,
  className
}: {
  rows: readonly BarRow[]
  color?: string
  first?: number
  onOpen?: (row: BarRow) => void
  className?: string
}): JSX.Element {
  const { t } = useTranslation()
  const [shown, setShown] = useState(first)
  const most = Math.max(1, ...rows.map((r) => r.value))
  const rest = rows.length - shown
  return (
    <div className={className}>
      <ul className="-mx-2 grid grid-cols-[minmax(0,1fr)_minmax(3.5rem,36%)_auto]">
        {rows.slice(0, shown).map((row) => {
          const inner = (
            <>
              <span className="truncate text-left" title={row.label}>
                <span className="font-medium">{row.label}</span>
                {row.note && <span className="ml-2 text-xs text-muted-foreground">{row.note}</span>}
              </span>
              <span className={cn('h-2 overflow-hidden rounded-full', row.of != null && 'bg-secondary')}>
                <span
                  className="tm-grow-x block h-full origin-left rounded-full"
                  style={{ width: `${(row.value / (row.of || most)) * 100}%`, minWidth: row.value ? 4 : 0, background: color }}
                />
              </span>
              <span className="min-w-8 text-right tabular-nums text-muted-foreground">{row.text ?? formatNumber(row.value)}</span>
            </>
          )
          const line = 'col-span-3 grid h-8 grid-cols-subgrid items-center gap-x-3 rounded-lg px-2 text-[13px]'
          return (
            <li key={row.key} className="contents">
              {onOpen ? (
                <button
                  type="button"
                  onClick={() => onOpen(row)}
                  className={cn(
                    line,
                    'transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                  )}
                >
                  {inner}
                </button>
              ) : (
                <div className={line}>{inner}</div>
              )}
            </li>
          )
        })}
      </ul>
      {rest > 0 && (
        <Button variant="ghost" size="sm" className="-ml-3 mt-1 text-primary" onClick={() => setShown((n) => n + MORE)}>
          {t('stats.showMore', { count: Math.min(rest, MORE) })}
        </Button>
      )}
    </div>
  )
}
