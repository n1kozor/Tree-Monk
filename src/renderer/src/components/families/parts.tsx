import { useTranslation } from 'react-i18next'
import { Dna, Heart, HeartCrack, Unlink2, Users, type LucideIcon } from 'lucide-react'
import type { Family, Person } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { Badge } from '@/components/ui/badge'
import { cn, fullName } from '@/lib/utils'
import type { FamilyKind, FamilyRow, SharedAncestry } from '@/lib/familyStats'

/** What the cards, the table and the timeline are given alike. */
export interface FamilyListProps {
  rows: FamilyRow[]
  ancestry: ReadonlyMap<string, SharedAncestry>
  selectedId: string | null
  onSelect: (id: string) => void
  /** Changes with what was asked for: the list starts over from the top. */
  resetKey: string
}

/** Accent per couple type — shared by cards, table and timeline bars. */
export const KIND_TONE: Record<FamilyKind, { bar: string; from: string; text: string; soft: string }> = {
  married: { bar: 'bg-primary/75', from: 'from-primary/75', text: 'text-primary', soft: 'bg-primary/10' },
  partner: { bar: 'bg-violet-500/75', from: 'from-violet-500/75', text: 'text-violet-600 dark:text-violet-400', soft: 'bg-violet-500/10' },
  other: { bar: 'bg-slate-400/75', from: 'from-slate-400/75', text: 'text-slate-500 dark:text-slate-400', soft: 'bg-slate-400/10' }
}

/** Icon for the union type — a heart would be ironic on a "no relationship". */
export const kindIcon = (relationship: Family['relationship']): LucideIcon =>
  relationship === 'none' ? Unlink2 : relationship === 'other' ? Users : Heart

export function KindIcon({
  relationship,
  className
}: {
  relationship: Family['relationship']
  className?: string
}): JSX.Element {
  const Icon = kindIcon(relationship)
  return <Icon className={className} />
}

/** Display name of a couple: "A & B", with the unknown side spelled out. */
export function coupleName(row: FamilyRow, unknown: string): string {
  const h = row.husband ? fullName(row.husband) : unknown
  const w = row.wife ? fullName(row.wife) : unknown
  return `${h} & ${w}`
}

/** Two overlapping avatars; an empty dashed circle for an unknown spouse. */
export function CoupleAvatars({
  row,
  size = 'h-11 w-11',
  className
}: {
  row: FamilyRow
  size?: string
  className?: string
}): JSX.Element {
  const one = (p: Person | null, extra: string): JSX.Element =>
    p ? (
      <PersonAvatar
        personId={p.id}
        name={fullName(p)}
        sex={p.sex}
        className={cn(size, 'shrink-0 text-sm ring-2 ring-card', extra)}
      />
    ) : (
      <div
        className={cn(
          size,
          'shrink-0 rounded-full border-2 border-dashed border-muted-foreground/30 bg-muted/40 ring-2 ring-card',
          extra
        )}
      />
    )
  return (
    <div className={cn('relative flex shrink-0 items-center', className)}>
      {one(row.husband, '')}
      {one(row.wife, '-ml-3')}
      <span className="absolute -bottom-0.5 left-1/2 grid h-4 w-4 -translate-x-1/2 place-items-center rounded-full bg-card shadow-sm ring-1 ring-border">
        <KindIcon
          relationship={row.family.relationship}
          className={cn('h-2.5 w-2.5', KIND_TONE[row.kind].text, row.kind === 'married' && 'fill-current')}
        />
      </span>
    </div>
  )
}

/** Up to `max` overlapping child avatars, then "+N". */
export function ChildrenStack({ kids, max = 6 }: { kids: Person[]; max?: number }): JSX.Element | null {
  if (!kids.length) return null
  const shown = kids.slice(0, max)
  return (
    <div className="flex items-center">
      {shown.map((c, i) => (
        <PersonAvatar
          key={c.id}
          personId={c.id}
          name={fullName(c)}
          sex={c.sex}
          className={cn('h-6 w-6 ring-2 ring-card', i > 0 && '-ml-1.5')}
        />
      ))}
      {kids.length > max && (
        <span className="-ml-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-muted px-1 text-[11px] font-semibold text-muted-foreground ring-2 ring-card tabular-nums">
          +{kids.length - max}
        </span>
      )}
    </div>
  )
}

/** What is out of the ordinary about a marriage: which one it was, what kind, whether
 *  it ended, and whether the two were related by blood. */
export function FamilyChips({
  row,
  ancestry,
  className
}: {
  row: FamilyRow
  ancestry?: SharedAncestry
  className?: string
}): JSX.Element | null {
  const { t } = useTranslation()
  const order = row.family.marriageOrder ?? 1
  const { relationship } = row.family
  if (order < 2 && !relationship && !row.divorced && !ancestry) return null
  return (
    <div className={cn('flex flex-wrap items-center gap-1', className)}>
      {order > 1 && <Badge>{t('person.marriageOrdinal', { count: order, ordinal: true })}</Badge>}
      {relationship && (
        <Badge className={cn(KIND_TONE[row.kind].soft, KIND_TONE[row.kind].text)}>{t(`relationship.${relationship}`)}</Badge>
      )}
      {row.divorced && (
        <Badge tone="family" icon={HeartCrack}>
          {t(`events.type.${row.events.some((e) => e.type === 'divorce') ? 'divorce' : 'separation'}`)}
          {row.endYear != null && <span className="tabular-nums">{row.endYear}</span>}
        </Badge>
      )}
      {ancestry && (
        <Badge
          tone="time"
          icon={Dna}
          title={t('families.relatedTip', { genA: ancestry.genA, genB: ancestry.genB })}
        >
          {t('families.related')}
        </Badge>
      )}
    </div>
  )
}
