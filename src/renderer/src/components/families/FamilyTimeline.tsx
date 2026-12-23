import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { GanttChart, HeartCrack } from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'
import { PageFill } from '@/components/layout/Page'
import { Card } from '@/components/ui/card'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import { timelineEnd, yearNum, type FamilyRow } from '@/lib/familyStats'
import { cn, fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { coupleName, KIND_TONE, type FamilyListProps } from './parts'

const birthYear = (child: FamilyRow['children'][number]): number | null =>
  yearNum(child.birthDate) ?? yearNum(child.christeningDate)

/** A step between the years on the axis that leaves about a dozen of them. */
const stepOf = (span: number): number => [1, 2, 5, 10, 20, 25, 50, 100, 200].find((s) => span / s <= 13) ?? 500

interface Placed {
  row: FamilyRow
  start: number
  end: number
}

/** The years of every family that is on the timeline, children born before the
 *  wedding or after its end included, so that the axis never moves while one scrolls. */
function axisOf(placed: readonly Placed[]): { min: number; span: number; ticks: number[] } {
  let min = Infinity
  let max = -Infinity
  for (const { row, start, end } of placed) {
    for (const year of [start, end, ...row.children.map(birthYear)]) {
      if (year == null) continue
      min = Math.min(min, year)
      max = Math.max(max, year)
    }
  }
  const pad = Math.max(2, Math.ceil((20 - (max - min)) / 2))
  min -= pad
  max += pad
  const step = stepOf(max - min)
  const ticks: number[] = []
  for (let year = Math.ceil(min / step) * step; year <= max; year += step) ticks.push(year)
  return { min, span: max - min, ticks }
}

function Legend(): JSX.Element {
  const { t } = useTranslation()
  const bar = (look: string, label: string): JSX.Element => (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn('h-2 w-5 rounded-full', look)} />
      {label}
    </span>
  )
  return (
    <>
      {bar(KIND_TONE.married.bar, t('relationship.married'))}
      {bar(KIND_TONE.partner.bar, t('relationship.partner'))}
      {bar(KIND_TONE.other.bar, t('families.kind.other'))}
      {bar('border border-dashed border-primary', t('families.timeline.estimated'))}
      {bar('bg-gradient-to-r from-primary/75 to-transparent', t('families.timeline.openEnd'))}
      <span className="inline-flex items-center gap-1.5">
        <span className="flex">
          <span className="h-2.5 w-2.5 rounded-full bg-pink-500 ring-2 ring-card" />
          <span className="-ml-0.5 h-2.5 w-2.5 rounded-full bg-teal-500 ring-2 ring-card" />
        </span>
        {t('families.timeline.childBirth')}
      </span>
      <span className="inline-flex items-center gap-1">
        <HeartCrack className="h-3.5 w-3.5 text-rose-500" />
        {t('events.type.divorce')}
      </span>
      <span className="inline-flex items-center gap-1">
        <span className="font-bold">†</span>
        {t('families.timeline.death')}
      </span>
    </>
  )
}

/** How the marriage ended, at the end of its bar. */
function End({ row, year, left }: { row: FamilyRow; year: number; left: string }): JSX.Element | null {
  const { t } = useTranslation()
  if (row.endReason === 'divorce' || row.endReason === 'separation') {
    return (
      <span
        className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
        style={{ left }}
        title={`${t(`events.type.${row.endReason}`)} · ${year}`}
      >
        <HeartCrack className="h-3.5 w-3.5 text-rose-500" />
      </span>
    )
  }
  if (row.endReason !== 'death') return null
  return (
    <span
      className="absolute top-1/2 ml-1.5 -translate-y-1/2 text-[11px] font-bold leading-none text-muted-foreground"
      style={{ left }}
      title={`${t('families.timeline.death')} · ${year}`}
    >
      †
    </span>
  )
}

export function FamilyTimeline({ rows, selectedId, onSelect, resetKey }: FamilyListProps): JSX.Element {
  const { t } = useTranslation()
  const selectPerson = useAppStore((s) => s.selectPerson)
  const now = new Date().getFullYear()
  const unknown = t('families.unknownSpouse')

  const placed = useMemo(
    () =>
      rows.flatMap((row): Placed[] => {
        const end = timelineEnd(row, now)
        return row.startYear != null && end != null ? [{ row, start: row.startYear, end }] : []
      }),
    [rows, now]
  )
  const axis = useMemo(() => axisOf(placed), [placed])
  const { limit, sentinelRef, scrollerRef } = useGrowingLimit(placed.length, resetKey, 150)
  const undated = rows.length - placed.length

  if (!placed.length) {
    return <EmptyState icon={GanttChart} title={t('families.timeline.empty')} note={t('families.timeline.emptyHint')} />
  }

  const at = (year: number): string => `${((year - axis.min) / axis.span) * 100}%`

  return (
    <PageFill>
      <Card className="flex min-h-0 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-5 py-3 text-xs text-muted-foreground">
          <Legend />
          {undated > 0 && <span className="ml-auto">{t('families.timeline.hidden', { count: undated })}</span>}
        </div>
        <div ref={scrollerRef} className="min-h-0 overflow-auto">
          <div className="relative min-w-[880px]">
            <div className="sticky top-0 z-20 flex h-9 items-center border-b border-border bg-card text-xs text-muted-foreground">
              <span className="w-72 shrink-0 pl-5 font-semibold">{t('families.col.couple')}</span>
              <span className="relative mr-8 h-full flex-1">
                {axis.ticks.map((year) => (
                  <span
                    key={year}
                    className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 tabular-nums"
                    style={{ left: at(year) }}
                  >
                    {year}
                  </span>
                ))}
              </span>
            </div>

            {/* One set of lines behind all rows. */}
            <div className="pointer-events-none absolute bottom-0 left-72 right-8 top-9">
              {axis.ticks.map((year) => (
                <span key={year} className="absolute inset-y-0 w-px bg-border/50" style={{ left: at(year) }} />
              ))}
              {now <= axis.min + axis.span && (
                <span
                  className="absolute inset-y-0 border-l border-dashed border-emerald-500/50"
                  style={{ left: at(now) }}
                />
              )}
            </div>

            {placed.slice(0, limit).map(({ row, start, end }) => {
              const { id } = row.family
              const tone = KIND_TONE[row.kind]
              const until = row.endYear ?? (row.ongoing ? t('families.ongoing') : '?')
              return (
                <div
                  key={id}
                  data-testid="family-timeline-row"
                  onClick={() => onSelect(id)}
                  className={cn(
                    'relative flex h-9 cursor-pointer items-center border-b border-border/40 transition-colors last:border-b-0',
                    selectedId === id ? 'bg-primary/10' : 'hover:bg-accent/50'
                  )}
                >
                  <button
                    type="button"
                    title={coupleName(row, unknown)}
                    className="w-72 shrink-0 truncate pl-5 pr-3 text-left text-[13px] focus-visible:outline-none focus-visible:underline"
                  >
                    {[row.husband, row.wife].map((p, i) => (
                      <span key={i}>
                        {i > 0 && <span className="text-muted-foreground"> & </span>}
                        <span className={p ? 'font-medium' : 'italic text-muted-foreground'}>{p ? fullName(p) : unknown}</span>
                      </span>
                    ))}
                  </button>
                  <div className="relative mr-8 h-full flex-1">
                    <span
                      title={`${row.startEstimated ? '~' : ''}${start}–${until}`}
                      className={cn(
                        'absolute top-1/2 h-2.5 min-w-1.5 -translate-y-1/2 rounded-full',
                        row.startEstimated
                          ? cn('border border-dashed border-current', tone.text)
                          : row.endYear != null
                            ? tone.bar
                            : cn('bg-gradient-to-r', tone.from, row.ongoing ? 'to-emerald-400/80' : 'to-transparent')
                      )}
                      style={{ left: at(start), width: `${((end - start) / axis.span) * 100}%` }}
                    />
                    <End row={row} year={end} left={at(end)} />
                    {row.children.map((child) => {
                      const year = birthYear(child)
                      if (year == null) return null
                      const relation = row.family.childRelations?.[child.id]
                      const kind = relation?.father ?? relation?.mother
                      return (
                        <button
                          key={child.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            selectPerson(child.id)
                          }}
                          title={[fullName(child), year, kind && t(`childRelation.${kind}`)].filter(Boolean).join(' · ')}
                          className={cn(
                            'absolute top-1/2 z-10 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card transition-transform hover:scale-150',
                            child.sex === 'F' ? 'bg-pink-500' : child.sex === 'M' ? 'bg-teal-500' : 'bg-slate-400'
                          )}
                          style={{ left: at(year) }}
                        />
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
          {limit < placed.length && <div ref={sentinelRef} className="h-16" />}
        </div>
      </Card>
    </PageFill>
  )
}
