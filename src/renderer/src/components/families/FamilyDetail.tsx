import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import {
  Baby,
  CalendarHeart,
  CalendarRange,
  Dna,
  Hourglass,
  MapPin,
  Network,
  Printer,
  Route,
  Users,
  X,
  type LucideIcon
} from 'lucide-react'
import type { Person } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { PersonChip } from '@/components/common/PersonChip'
import { PersonRow } from '@/components/common/PersonRow'
import { FamilySheetDialog } from '@/components/print/PrintSheets'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/notice'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useDateFormat } from '@/hooks/useDateFormat'
import type { FamilyRow, SharedAncestry } from '@/lib/familyStats'
import { eventTypeName } from '@/lib/eventType'
import { cn, fullName, lifeYears } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { WeddingDate } from './FamilyCards'
import { FamilyChips, KIND_TONE, KindIcon } from './parts'

function Fact({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }): JSX.Element | null {
  if (!children) return null
  return (
    <div className="flex gap-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="text-xs text-muted-foreground">{label}</p>
        {children}
      </div>
    </div>
  )
}

function Spouse({ person, age }: { person: Person | null; age: number | null }): JSX.Element {
  const { t } = useTranslation()
  const selectPerson = useAppStore((s) => s.selectPerson)
  if (!person) {
    return (
      <div className="flex flex-col items-center gap-2 p-1.5 text-center">
        <span className="h-16 w-16 rounded-full border-2 border-dashed border-muted-foreground/30 bg-muted/40" />
        <span className="text-sm italic text-muted-foreground">{t('families.unknownSpouse')}</span>
      </div>
    )
  }
  return (
    <button
      type="button"
      onClick={() => selectPerson(person.id)}
      className="flex min-w-0 flex-col items-center gap-1 rounded-xl p-1.5 text-center transition-colors hover:bg-accent/60"
    >
      <PersonAvatar
        personId={person.id}
        name={fullName(person)}
        sex={person.sex}
        className="mb-1 h-16 w-16 text-lg ring-2 ring-border"
      />
      <span className="line-clamp-2 text-sm font-semibold leading-tight">{fullName(person)}</span>
      <span className="text-xs tabular-nums text-muted-foreground">{lifeYears(person) || '—'}</span>
      {age != null && (
        <span className="text-xs text-muted-foreground">{t('families.detail.ageAtWedding', { count: age })}</span>
      )}
    </button>
  )
}

export function FamilyDetail({
  row,
  ancestry,
  onClose
}: {
  row: FamilyRow
  ancestry?: SharedAncestry
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  const selectPerson = useAppStore((s) => s.selectPerson)
  const focusPersonTree = useAppStore((s) => s.focusPersonTree)
  const openKinship = useAppStore((s) => s.openKinship)
  const families = useAppStore((s) => s.families)
  const peopleById = useAppStore((s) => s.peopleById)
  const [sheetOpen, setSheetOpen] = useState(false)
  const { husband, wife, family } = row
  const anchor = husband ?? wife

  /** The children of each child, out of every one of their families. */
  const childrenOf = useMemo(() => {
    const of = new Map(row.children.map((c) => [c.id, new Set<string>()]))
    for (const f of families) {
      for (const parent of [f.husbandId, f.wifeId]) {
        const known = parent && of.get(parent)
        if (known) f.childIds.forEach((id) => known.add(id))
      }
    }
    return of
  }, [families, row.children])
  const grandchildren = new Set([...childrenOf.values()].flatMap((ids) => [...ids])).size

  const duration = (): string | null => {
    if (row.durationYears == null) return null
    const how = row.ongoing
      ? t('families.ongoing')
      : row.endReason === 'divorce'
        ? t('families.detail.untilDivorce', { year: row.endYear })
        : row.endReason === 'separation'
          ? t('families.detail.untilSeparation', { year: row.endYear })
          : row.endReason === 'death'
            ? t('families.detail.untilDeath', { year: row.endYear })
            : null
    return [t('families.years', { count: row.durationYears }), how].filter(Boolean).join(' · ')
  }
  const ageGap = (): string | null => {
    if (row.ageGap == null) return null
    if (row.ageGap === 0) return t('families.detail.gapNone')
    return t(row.ageGap > 0 ? 'families.detail.gapHusband' : 'families.detail.gapWife', { count: Math.abs(row.ageGap) })
  }
  const firstChild = (): string | null => {
    if (row.firstChildYear == null || row.marriageYear == null) return null
    const gap = row.firstChildYear - row.marriageYear
    if (gap === 0) return t('families.detail.firstChildSameYear')
    return t(gap > 0 ? 'families.detail.firstChildAfter' : 'families.detail.firstChildBefore', { count: Math.abs(gap) })
  }

  const kindIcon = cn('h-4 w-4', KIND_TONE[row.kind].text, row.kind === 'married' && 'fill-current')

  return (
    <motion.aside
      initial={{ x: 24, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 420, damping: 36 }}
      data-testid="family-detail"
      className="absolute inset-y-0 right-0 z-20 flex w-[420px] max-w-full flex-col border-l border-border bg-background shadow-2xl xl:static xl:z-auto xl:shrink-0 xl:shadow-none"
    >
      <header className="flex items-center gap-3 border-b border-border/60 py-3 pl-5 pr-3">
        <span className={cn('grid h-7 w-7 place-items-center rounded-lg', KIND_TONE[row.kind].soft)}>
          <KindIcon relationship={family.relationship} className={kindIcon} />
        </span>
        <h2 className="flex-1 truncate text-sm font-semibold">{t('person.family')}</h2>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose} title={t('common.close')}>
          <X />
        </Button>
      </header>

      <ScrollArea className="flex-1">
        <div className="space-y-5 p-5">
          <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-1">
            <Spouse person={husband} age={row.husbandAge} />
            <span className="mt-6 grid h-8 w-8 place-items-center rounded-full bg-card ring-1 ring-border">
              <KindIcon relationship={family.relationship} className={kindIcon} />
            </span>
            <Spouse person={wife} age={row.wifeAge} />
          </div>
          <FamilyChips row={row} ancestry={ancestry} className="justify-center" />

          <Card className="space-y-3.5 p-4">
            <Fact icon={CalendarHeart} label={t('families.detail.wedding')}>
              <p title={row.startEstimated ? t('families.estimatedStart') : undefined}>
                <WeddingDate row={row} />
              </p>
              {row.marriagePlace && (
                <p className="mt-0.5 flex items-start gap-1 text-xs text-muted-foreground">
                  <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
                  {row.marriagePlace}
                </p>
              )}
            </Fact>
            <Fact icon={Hourglass} label={t('families.col.duration')}>
              {duration()}
            </Fact>
            <Fact icon={CalendarRange} label={t('families.stats.ageGap')}>
              {ageGap()}
            </Fact>
            <Fact icon={Baby} label={t('families.detail.firstChild')}>
              {firstChild()}
            </Fact>
            <Fact icon={Users} label={t('families.detail.grandchildren')}>
              {grandchildren > 0 && <span className="tabular-nums">{grandchildren}</span>}
            </Fact>
          </Card>

          {ancestry && (
            <Notice icon={Dna}>
              <p className="font-semibold">{t('families.detail.related')}</p>
              <p>{t('families.detail.relatedBody', { genA: ancestry.genA, genB: ancestry.genB })}</p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-foreground">
                {ancestry.ancestorIds.map((id) => {
                  const ancestor = peopleById.get(id)
                  return ancestor && <PersonChip key={id} person={ancestor} onOpen={() => selectPerson(id)} />
                })}
              </div>
            </Notice>
          )}

          {row.events.length > 0 && (
            <section className="space-y-2">
              <h3 className="tm-heading">{t('families.detail.events')}</h3>
              <Card className="divide-y divide-border/60 px-4">
                {row.events.map((e) => (
                  <div key={e.id} className="py-2.5 text-[13px]">
                    <p className="font-medium">{eventTypeName(t, e.type)}</p>
                    <p className="text-xs text-muted-foreground">
                      {[e.date && formatDate(e.date), e.place, e.value].filter(Boolean).join(' · ') || '—'}
                    </p>
                  </div>
                ))}
              </Card>
            </section>
          )}

          <section className="space-y-2">
            <h3 className="tm-heading">
              {row.children.length ? t('families.childrenN', { count: row.children.length }) : t('families.noChildren')}
            </h3>
            {row.children.length > 0 && (
              <Card className="p-1.5">
                {row.children.map((child) => {
                  const relation = family.childRelations?.[child.id]
                  const kind = relation?.father ?? relation?.mother
                  const own = childrenOf.get(child.id)?.size ?? 0
                  return (
                    <PersonRow
                      key={child.id}
                      person={child}
                      note={own > 0 && t('families.childrenN', { count: own })}
                      onOpen={() => selectPerson(child.id)}
                    >
                      {kind && <Badge tone="time">{t(`childRelation.${kind}`)}</Badge>}
                    </PersonRow>
                  )
                })}
              </Card>
            )}
          </section>

          {family.notes && (
            <section className="space-y-2">
              <h3 className="tm-heading">{t('person.notes')}</h3>
              <Card className="whitespace-pre-wrap p-4 text-[13px]">{family.notes}</Card>
            </section>
          )}
        </div>
      </ScrollArea>

      {anchor && (
        <footer className="flex flex-wrap gap-2 border-t border-border/60 px-5 py-3">
          <Button
            variant="outline"
            size="sm"
            title={t('families.detail.showOnTree')}
            onClick={() => focusPersonTree(anchor.id)}
          >
            <Network />
            {t('person.treeShort')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setSheetOpen(true)}>
            <Printer />
            {t('print.familySheet')}
          </Button>
          {husband && wife && (
            <Button variant="outline" size="sm" onClick={() => openKinship(wife.id, husband.id)}>
              <Route />
              {t('nav.kinship')}
            </Button>
          )}
        </footer>
      )}
      <FadeOut>
        {sheetOpen && anchor && <FamilySheetDialog personId={anchor.id} onClose={() => setSheetOpen(false)} />}
      </FadeOut>
    </motion.aside>
  )
}
