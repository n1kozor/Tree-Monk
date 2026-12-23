import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type MutableRefObject,
  type ReactNode
} from 'react'
import { useTranslation } from 'react-i18next'
import { Check, UserPlus, Users } from 'lucide-react'
import { cn, formatName } from '@/lib/utils'
import type { PedigreeValues } from '@/store/usePedigreeSettings'
import type { PedigreeCouple, PedigreePerson, Sex } from '@shared/types'

/*
 * What the two trees made of cards have in common — the lying pedigree and the
 * standing one: their look, their colours, their small menus.
 */

/** The display settings a card tree is drawn with. */
export type PedigreeLayout = Pick<
  PedigreeValues,
  | 'colGap'
  | 'rowGap'
  | 'accent'
  | 'connectorWidth'
  | 'connectorOpacity'
  | 'background'
  | 'contrast'
  | 'brightness'
  | 'saturation'
  | 'sepia'
  | 'cardBg'
  | 'cardBorder'
  | 'cardBorderWidth'
  | 'cardRadius'
  | 'cardShadow'
>

/** Room around the content of a chart. */
export const PAD = 80

/** Silhouette tints, as PersonAvatar draws them. */
export const SEX_TINT: Record<string, string> = { M: 'bg-teal-500/20', F: 'bg-pink-500/20' }

/** “1850–1912”, “1985–living”: what stands under a name. */
export function lifespan(p: PedigreePerson, living: string, deceased: string): string {
  if (p.birthYear && p.deathYear) return `${p.birthYear}–${p.deathYear}`
  if (p.birthYear) return `${p.birthYear}–${p.living ? living : deceased}`
  if (p.deathYear) return `–${p.deathYear}`
  return p.living ? living : deceased
}

/** Per-card look (frame, background, radius, shadow) — set from the display
 *  settings at the chart root, consumed by every card in every card-based view. */
export interface CardStyle {
  bg: string
  border: string
  borderWidth: number
  radius: number
  shadow: boolean
}
const CardStyleContext = createContext<CardStyle>({
  bg: 'auto',
  border: 'auto',
  borderWidth: 1,
  radius: 12,
  shadow: true
})
export const useCardStyle = (): CardStyle => useContext(CardStyleContext)

type CardColor = (id: string) => string | null | undefined
const CardColorContext = createContext<CardColor | null>(null)
/** The colour a person has while the tree is colour-coded (sex, century, surname, place). */
export function useCardColor(id?: string | null): string | null {
  const colorOf = useContext(CardColorContext)
  return (id && colorOf?.(id)) || null
}

const KinshipContext = createContext<Map<string, string> | null>(null)
/** What is unusual about the marriages of a person (cousins, step-siblings), in words. */
export function useKinshipNote(id?: string | null): string | undefined {
  const notes = useContext(KinshipContext)
  return id ? notes?.get(id) : undefined
}

/** True if a `#rrggbb` colour is dark (so text on it should be light). Uses
 *  perceived luminance; non-hex (e.g. 'auto') is treated as not-dark. */
function isDarkColor(hex: string): boolean {
  const m = hex.replace('#', '')
  if (m.length < 6) return false
  const r = parseInt(m.slice(0, 2), 16)
  const g = parseInt(m.slice(2, 4), 16)
  const b = parseInt(m.slice(4, 6), 16)
  if ([r, g, b].some((n) => Number.isNaN(n))) return false
  return 0.299 * r + 0.587 * g + 0.114 * b < 140
}

/** Resolves the card-style settings into concrete CSS for a card wrapper.
 *  `accent` is the active accent colour (used when border is set to 'accent'),
 *  `selected` highlights the card with the accent ring regardless of the base.
 *  When a custom card background is set, the theme text variables are flipped so
 *  text stays readable: light text on a dark card, dark text on a light card. */
export function cardStyleCss(cs: CardStyle, accent: string, selected: boolean): CSSProperties {
  const border =
    cs.border === 'accent' ? accent : cs.border === 'auto' ? 'hsl(var(--border))' : cs.border
  // Override the foreground/muted/border theme vars (they cascade to every child
  // via Tailwind's text-foreground / text-muted-foreground / border-border).
  const textVars =
    cs.bg === 'auto'
      ? {}
      : isDarkColor(cs.bg)
        ? { '--foreground': '210 40% 98%', '--muted-foreground': '214 20% 80%', '--border': '215 20% 50%', '--secondary': '215 25% 27%' }
        : { '--foreground': '222 47% 11%', '--muted-foreground': '215 16% 40%', '--border': '214 20% 84%', '--secondary': '210 40% 94%' }
  return {
    borderRadius: cs.radius,
    borderWidth: cs.borderWidth,
    borderStyle: 'solid',
    ...textVars,
    // Names (and any text without an explicit colour) INHERIT `color`, so set it
    // on the card from the (now overridden) foreground var — else they'd keep the
    // page-level colour and stay dark on a dark card.
    ...(cs.bg !== 'auto' ? { backgroundColor: cs.bg, color: 'hsl(var(--foreground))' } : {}),
    ...(selected
      ? { borderColor: accent, boxShadow: `0 0 0 1px ${accent}55, 0 10px 20px -8px rgba(0,0,0,0.5)` }
      : { borderColor: border, boxShadow: cs.shadow ? '0 10px 20px -12px rgba(0,0,0,0.45)' : 'none' })
  } as CSSProperties
}

/** The CSS filter of the canvas look settings — none at all when they are
 *  neutral: a filter makes the browser re-render the whole canvas off-screen on
 *  every frame, which is what made panning crawl on weak machines. */
export function canvasFilter(l: Pick<PedigreeLayout, 'contrast' | 'brightness' | 'saturation' | 'sepia'>): string | undefined {
  if (l.contrast === 1 && l.brightness === 1 && l.saturation === 1 && l.sepia === 0) return undefined
  return `contrast(${l.contrast}) brightness(${l.brightness}) saturate(${l.saturation}) sepia(${l.sepia})`
}

/** Ids (cards and connectors) that the latest layout change revealed, and when.
 *  A card mounting right after that change animates in; one that mounts later —
 *  panned into view — just appears. */
export interface Fresh {
  ids: Set<string>
  at: number
}
export const isFresh = (f: Fresh, id: string): boolean => f.ids.has(id) && performance.now() - f.at < 700

/** Track which of `current` ids are new since the previously committed layout.
 *  `current` must keep its identity until the layout changes (memoise it). */
export function useFreshIds(current: Set<string>): MutableRefObject<Fresh> {
  const committed = useRef<Set<string> | null>(null)
  const fresh = useRef<Fresh>({ ids: new Set(), at: 0 })
  const computed = useMemo(() => {
    const prev = committed.current
    const ids = new Set<string>()
    for (const id of current) if (!prev || !prev.has(id)) ids.add(id)
    return { ids, at: performance.now() }
  }, [current])
  fresh.current = computed
  useEffect(() => {
    committed.current = current
  }, [current])
  return fresh
}

/** The canvas of a card tree, with everything its cards ask for. */
export function ChartFrame({
  layout,
  cardColor,
  kinshipNotes,
  children
}: {
  layout: PedigreeLayout
  cardColor?: CardColor
  kinshipNotes?: Map<string, string>
  children: ReactNode
}): JSX.Element {
  const { cardBg, cardBorder, cardBorderWidth, cardRadius, cardShadow, background } = layout
  const cardStyle = useMemo<CardStyle>(
    () => ({ bg: cardBg, border: cardBorder, borderWidth: cardBorderWidth, radius: cardRadius, shadow: cardShadow }),
    [cardBg, cardBorder, cardBorderWidth, cardRadius, cardShadow]
  )
  return (
    <div
      className="absolute inset-0"
      style={{ background: background === 'auto' ? 'hsl(var(--background))' : background }}
    >
      <KinshipContext.Provider value={kinshipNotes ?? null}>
        <CardColorContext.Provider value={cardColor ?? null}>
          <CardStyleContext.Provider value={cardStyle}>{children}</CardStyleContext.Provider>
        </CardColorContext.Provider>
      </KinshipContext.Provider>
    </div>
  )
}

/** A small menu beside the button on a card that opened it; a click anywhere else closes it. */
function CardMenu({
  title,
  className,
  onClose,
  children
}: {
  title?: string
  className?: string
  onClose: () => void
  children: ReactNode
}): JSX.Element {
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div
        className={cn('glass-strong absolute z-50 overflow-hidden rounded-xl p-1 text-popover-foreground', className)}
      >
        {title && <p className="truncate px-2 py-1 text-[11px] font-medium text-muted-foreground">{title}</p>}
        {children}
      </div>
    </>
  )
}

const MENU_ITEM = 'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-accent'

/** Asks which parent is to be added to somebody without any. */
export function AddParentMenu({
  name,
  className,
  onAdd,
  onClose
}: {
  /** Whose parent. */
  name: string
  className?: string
  onAdd: (sex: Sex) => void
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const item = (sex: Sex, label: string, tint: string): JSX.Element => (
    <button
      className={MENU_ITEM}
      onClick={() => {
        onClose()
        onAdd(sex)
      }}
    >
      <UserPlus className={cn('h-3.5 w-3.5', tint)} /> {label}
    </button>
  )
  return (
    <CardMenu title={name} className={cn('w-44', className)} onClose={onClose}>
      {item('M', t('tree.addFather'), 'text-sky-500')}
      {item('F', t('tree.addMother'), 'text-pink-500')}
    </CardMenu>
  )
}

/** The marriages of somebody who had several: which one the tree is to go on with. */
export function UnionMenu({
  unions,
  shown,
  className,
  onPick,
  onClose
}: {
  unions: PedigreeCouple['primaryUnions']
  /** The family that is drawn now. */
  shown?: string | null
  className?: string
  onPick: (familyId: string) => void
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  return (
    <CardMenu title={t('tree.switchUnion')} className={cn('w-56', className)} onClose={onClose}>
      {unions.map(({ familyId, marriageOrder, spouseGiven, spouseSurname, spouseName }) => (
        <button
          key={familyId}
          className={cn(MENU_ITEM, familyId === shown && 'tm-chosen hover:bg-primary/20')}
          onClick={() => {
            onClose()
            onPick(familyId)
          }}
        >
          <Users className="h-3.5 w-3.5 shrink-0 opacity-60" />
          <span className="min-w-0 flex-1 truncate">
            {marriageOrder ? `${marriageOrder}. ` : ''}
            {formatName(spouseGiven, spouseSurname) || spouseName}
          </span>
          {familyId === shown && <Check className="h-3.5 w-3.5 shrink-0" />}
        </button>
      ))}
    </CardMenu>
  )
}
