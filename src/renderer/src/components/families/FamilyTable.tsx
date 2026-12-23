import { useTranslation } from 'react-i18next'
import { PageFill } from '@/components/layout/Page'
import { RowButton, TableCard, Td, Th } from '@/components/ui/table'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import type { FamilySort } from '@/lib/familyFilter'
import { Duration, SpouseLine, WeddingDate } from './FamilyCards'
import { CoupleAvatars, FamilyChips, type FamilyListProps } from './parts'

const NOTHING = <span className="text-muted-foreground/60">—</span>

export function FamilyTable({
  rows,
  ancestry,
  selectedId,
  onSelect,
  resetKey,
  sort,
  onSort
}: FamilyListProps & { sort: FamilySort; onSort: (sort: FamilySort) => void }): JSX.Element {
  const { t } = useTranslation()
  const { limit, sentinelRef, scrollerRef } = useGrowingLimit(rows.length, resetKey)
  const down = (by: FamilySort): 'down' | false => sort === by && 'down'

  return (
    <PageFill>
      <TableCard
        scrollerRef={scrollerRef}
        after={limit < rows.length && <div ref={sentinelRef} className="h-16" />}
        className="min-w-[60rem]"
      >
        <thead>
          <tr>
            <Th sorted={sort === 'name' && 'up'} onSort={() => onSort('name')} className="w-[30%]">
              {t('families.col.couple')}
            </Th>
            <Th
              sorted={sort === 'marriageAsc' ? 'up' : down('marriageDesc')}
              onSort={() => onSort(sort === 'marriageAsc' ? 'marriageDesc' : 'marriageAsc')}
            >
              {t('families.detail.wedding')}
            </Th>
            <Th>{t('person.place')}</Th>
            <Th sorted={down('children')} onSort={() => onSort('children')}>
              {t('person.children')}
            </Th>
            <Th sorted={down('duration')} onSort={() => onSort('duration')}>
              {t('families.col.duration')}
            </Th>
            <Th>{t('families.col.ages')}</Th>
            <Th>{t('families.col.status')}</Th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map((row) => {
            const { id } = row.family
            return (
              <RowButton key={id} data-testid="family-row" chosen={selectedId === id} onOpen={() => onSelect(id)}>
                <Td>
                  <span className="flex items-center gap-3">
                    <CoupleAvatars row={row} size="h-8 w-8" />
                    <span className="min-w-0 flex-1 leading-5">
                      <SpouseLine person={row.husband} />
                      <SpouseLine person={row.wife} />
                    </span>
                  </span>
                </Td>
                <Td className="whitespace-nowrap">
                  {row.marriageDate || row.startEstimated ? <WeddingDate row={row} /> : NOTHING}
                </Td>
                <Td className="max-w-56 truncate text-muted-foreground" title={row.marriagePlace ?? undefined}>
                  {row.marriagePlace || NOTHING}
                </Td>
                <Td className="tabular-nums">{row.children.length || NOTHING}</Td>
                <Td>{row.durationYears == null ? NOTHING : <Duration row={row} />}</Td>
                <Td className="whitespace-nowrap tabular-nums text-muted-foreground">
                  {row.husbandAge != null || row.wifeAge != null
                    ? `${row.husbandAge ?? '?'} / ${row.wifeAge ?? '?'}`
                    : NOTHING}
                </Td>
                <Td>
                  <FamilyChips row={row} ancestry={ancestry.get(id)} />
                </Td>
              </RowButton>
            )
          })}
        </tbody>
      </TableCard>
    </PageFill>
  )
}
