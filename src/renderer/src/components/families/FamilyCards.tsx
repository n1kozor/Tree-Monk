import { useTranslation } from 'react-i18next'
import { CalendarHeart, Hourglass, MapPin } from 'lucide-react'
import type { Person } from '@shared/types'
import { PageBody } from '@/components/layout/Page'
import { CardButton } from '@/components/ui/card'
import { useDateFormat } from '@/hooks/useDateFormat'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import type { FamilyRow } from '@/lib/familyStats'
import { cn, fullName, lifeYears } from '@/lib/utils'
import { ChildrenStack, CoupleAvatars, FamilyChips, type FamilyListProps } from './parts'

/** The name and the years of one of the couple, on one line. */
export function SpouseLine({ person, className }: { person: Person | null; className?: string }): JSX.Element {
  const { t } = useTranslation()
  return (
    <span className={cn('flex min-w-0 items-baseline gap-1.5', className)}>
      <span className={cn('truncate font-semibold', !person && 'font-normal italic text-muted-foreground')}>
        {person ? fullName(person) : t('families.unknownSpouse')}
      </span>
      {person && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{lifeYears(person)}</span>}
    </span>
  )
}

/** The date of the wedding, or else its estimated year. */
export function WeddingDate({ row }: { row: FamilyRow }): JSX.Element {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  if (row.marriageDate) return <span className="tabular-nums">{formatDate(row.marriageDate)}</span>
  if (row.startEstimated) {
    return (
      <span className="italic tabular-nums" title={t('families.estimatedStart')}>
        ~{row.startYear}
      </span>
    )
  }
  return <span className="italic opacity-70">{t('families.noDate')}</span>
}

/** Years married, with a green dot while the couple still is. */
export function Duration({ row }: { row: FamilyRow }): JSX.Element | null {
  const { t } = useTranslation()
  if (row.durationYears == null) return null
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums">
      {t('families.years', { count: row.durationYears })}
      {row.ongoing && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" title={t('families.ongoing')} />}
    </span>
  )
}

export function FamilyCards({ rows, ancestry, selectedId, onSelect, resetKey }: FamilyListProps): JSX.Element {
  const { t } = useTranslation()
  const { limit, sentinelRef, scrollerRef } = useGrowingLimit(rows.length, resetKey)

  return (
    <PageBody ref={scrollerRef}>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] gap-3">
        {rows.slice(0, limit).map((row) => {
          const { id } = row.family
          return (
            <CardButton
              key={id}
              data-testid="family-card"
              onClick={() => onSelect(id)}
              className={cn('flex flex-col gap-3 p-4', selectedId === id && 'border-primary ring-2 ring-primary/30')}
            >
              <span className="flex w-full items-center gap-3">
                <CoupleAvatars row={row} />
                <span className="min-w-0 flex-1 text-sm leading-[1.375rem]">
                  <SpouseLine person={row.husband} />
                  <SpouseLine person={row.wife} />
                </span>
              </span>
              <span className="flex w-full min-w-0 items-center gap-3 text-xs text-muted-foreground">
                <span className="flex shrink-0 items-center gap-1.5">
                  <CalendarHeart className="h-3.5 w-3.5 opacity-70" />
                  <WeddingDate row={row} />
                </span>
                {row.marriagePlace && (
                  <span className="flex min-w-0 items-center gap-1" title={row.marriagePlace}>
                    <MapPin className="h-3 w-3 shrink-0 opacity-70" />
                    <span className="truncate">{row.marriagePlace}</span>
                  </span>
                )}
              </span>
              <span className="mt-auto flex min-h-6 w-full items-center gap-2 text-xs text-muted-foreground">
                <ChildrenStack kids={row.children} max={7} />
                <span className="min-w-0 flex-1 truncate">
                  {row.children.length ? t('families.childrenN', { count: row.children.length }) : t('families.noChildren')}
                </span>
                {row.durationYears != null && (
                  <span className="flex shrink-0 items-center gap-1">
                    <Hourglass className="h-3 w-3 opacity-70" />
                    <Duration row={row} />
                  </span>
                )}
              </span>
              <FamilyChips row={row} ancestry={ancestry.get(id)} />
            </CardButton>
          )
        })}
      </div>
      {limit < rows.length && <div ref={sentinelRef} className="h-16" />}
    </PageBody>
  )
}
