import { memo, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsDownUp, ChevronUp, Link2, Maximize2, Plus, TreeDeciduous, UserPlus, Users } from 'lucide-react'
import { useAppStore } from '@/store/useAppStore'
import { usePedigreeSettings, labelStyle } from '@/store/usePedigreeSettings'
import type { PedigreeCouple, PedigreePerson, Sex } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { cn, formatName } from '@/lib/utils'
import { KinshipContext, useKinshipNote } from './kinshipContext'
import { PanZoom, inWindow, useTreeLod, useTreeWindow } from './PanZoom'
import {
  PAD,
  CardStyleContext,
  canvasFilter,
  cardStyleCss,
  isFresh,
  useCardStyle,
  useFreshIds,
  type CardStyle,
  type Fresh,
  type PedigreeLayout
} from './PedigreeChart'

// ---- Portrait geometry (everything is an UPRIGHT card) ----------------------
const TILE_W = 100
const TILE_GAP = 8
const COUPLE_W = TILE_W * 2 + TILE_GAP // 208
const CPL_H = 136
const SIBC_W = 80 // a small (collateral / descendant) tile
const SIBC_H = 116
const SIBPAIR_GAP = 6 // gap between a small person and their spouse
const PAIR_W = SIBC_W * 2 + SIBPAIR_GAP // 166
const PAIR_OFF = (SIBC_W + SIBPAIR_GAP) / 2 // blood-tile offset from a pair's centre
const SIBC_GAP = 16 // gap between sibling units
// Bounding-box slack for connectors: stroke width + rounded corners.
const LINK_PAD = 16

const unitW = (hasSpouse: boolean): number => (hasSpouse ? PAIR_W : SIBC_W)
const bloodCx = (centre: number, hasSpouse: boolean): number => (hasSpouse ? centre - PAIR_OFF : centre)
const tilesOf = (centre: number, hasSpouse: boolean): number[] => (hasSpouse ? [centre - PAIR_OFF, centre + PAIR_OFF] : [centre])

const clamp2: React.CSSProperties = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', wordBreak: 'normal', overflowWrap: 'normal', hyphens: 'none' }
const TINY = 'flex h-[18px] w-[18px] items-center justify-center rounded-full border bg-background shadow-sm transition-colors'

/** Vertical connector: straight V → H → V with small rounded 90° corners. */
function velbow(x1: number, y1: number, x2: number, y2: number): string {
  if (Math.abs(x1 - x2) < 1) return `M ${x1} ${y1} V ${y2}`
  const midY = (y1 + y2) / 2
  const r = Math.min(8, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2)
  const ydir = y2 > y1 ? 1 : -1
  const xdir = x2 > x1 ? 1 : -1
  return `M ${x1} ${y1} V ${midY - r * ydir} Q ${x1} ${midY} ${x1 + r * xdir} ${midY} H ${x2 - r * xdir} Q ${x2} ${midY} ${x2} ${midY + r * ydir} V ${y2}`
}

function lifespan(p: PedigreePerson, living: string, deceased: string): string {
  if (p.birthYear && p.deathYear) return `${p.birthYear}–${p.deathYear}`
  if (p.birthYear) return `${p.birthYear}–${p.living ? living : deceased}`
  if (p.deathYear) return `–${p.deathYear}`
  return p.living ? living : deceased
}

const sexRing = (sex?: Sex): string => (sex === 'M' ? '#0ea5e9' : sex === 'F' ? '#f43f5e' : '#94a3b8')
/** Silhouette tints, as PersonAvatar draws them (for the shape-only tiles). */
const SEX_TINT: Record<string, string> = { M: 'bg-teal-500/20', F: 'bg-pink-500/20' }

interface Node {
  couple: PedigreeCouple
  slotId: string
  gen: number
  x: number
  y: number
  uid: string
  sibsL: PedigreePerson[]
  sibsR: PedigreePerson[]
  leftOpen: boolean
  rightOpen: boolean
}
interface SmallNode {
  key: string
  person: PedigreePerson
  spouse: PedigreePerson | null
  x: number // unit centre
  y: number // top
  coupleId?: string
  hasChildren: boolean
  isSibling: boolean
}
interface Link {
  id: string
  x1: number
  y1: number
  x2: number
  y2: number
  elbow: boolean
  /** Fork branch: (x1,y1)=fork centre, x2=parent-tile x, y2=parent bottom; the
   *  90° corner at (x2,y1) is rounded. */
  fork?: boolean
  stroke?: string
  /** Dashed = this parent is NOT the blood ancestor (a switched, non-lineage spouse). */
  dashed?: boolean
  /** The SVG path, filled in once the layout is final. */
  d?: string
}

/** Rounded fork branch: horizontal from the centre to the tile, then up into it. */
function forkPath(cx: number, jy: number, px: number, pby: number): string {
  if (Math.abs(px - cx) < 1) return `M ${px} ${jy} V ${pby}`
  const dir = px > cx ? 1 : -1
  const vdir = pby > jy ? 1 : -1
  const r = Math.min(8, Math.abs(px - cx) / 2, Math.abs(jy - pby) / 2)
  return `M ${cx} ${jy} H ${px - r * dir} Q ${px} ${jy} ${px} ${jy + r * vdir} V ${pby}`
}

/** Inputs every card shares — ONE stable object, so a card re-renders only when
 *  its own data, flags, position or the zoom level change. */
interface PortraitEnv {
  accent: string
  living: string
  deceased: string
  highlightIds?: Set<string>
  onSelectPerson: (id: string) => void
  onRecenter: (id: string) => void
  onAddParent: (childId: string, sex: Sex) => void
  onAddSpouse: (familyId: string, role: 'husband' | 'wife') => void
  toggleAncSide: (couple: PedigreeCouple, side: 'father' | 'mother') => void
  toggleSibSide: (couple: PedigreeCouple, side: 'father' | 'mother') => void
  switchInPlace: (slotId: string, personId: string, familyId: string) => void
  toggleSibDown: (personId: string) => void
  toggleDescOpen: (coupleId: string) => void
  toggleRootDesc: () => void
  fresh: MutableRefObject<Fresh>
}

// =============================================================================
//  One UPRIGHT person card — used everywhere (just `compact` smaller).
// =============================================================================
const UprightPerson = memo(function UprightPerson({
  person, compact, isRoot, env, onAddEmpty, addLabel
}: {
  person: PedigreePerson | null
  compact?: boolean
  isRoot?: boolean
  env: PortraitEnv
  onAddEmpty?: () => void
  addLabel?: string
}): JSX.Element {
  const w = compact ? SIBC_W : TILE_W
  const h = compact ? SIBC_H : CPL_H
  // Level of detail: no photos when zoomed out, plain shapes when far out.
  const lod = useTreeLod()
  const kinNote = useKinshipNote(person?.id)
  const fsChange = useAppStore((s) => (person ? s.fsChanges[person.id] : undefined))
  const { t: tFs } = useTranslation()
  const fsTitle = tFs('fs.updateAvailable')
  const cardStyle: CardStyle = useCardStyle()
  const labelStrength = usePedigreeSettings((s) => s.labelStrength)
  if (!person) {
    return (
      <div className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border/70 bg-card/40" style={{ width: w, height: h }}>
        <div className="flex h-11 w-11 items-center justify-center rounded-full border border-dashed border-border">{onAddEmpty && lod !== 'mini' && <Plus className="h-4 w-4 text-muted-foreground/60" />}</div>
        {lod === 'mini' ? null : onAddEmpty && addLabel ? <button onClick={onAddEmpty} className="px-1 text-[10px] font-medium leading-tight text-primary hover:underline">{addLabel}</button> : <span className="text-xs text-muted-foreground/50">—</span>}
      </div>
    )
  }
  const display = formatName(person.given, person.surname) || person.name
  const matched = env.highlightIds?.has(person.id)
  const dimmed = !!env.highlightIds && !matched
  // Zoomed far out: the tile as plain shapes — same frame and footprint, no text.
  if (lod === 'mini') {
    return (
      <div
        className={cn('relative flex flex-col items-center gap-1.5 border', cardStyle.bg === 'auto' && 'bg-card', compact ? 'px-1 py-1.5' : 'px-1.5 py-2', matched && 'bg-primary/10', dimmed && 'opacity-25')}
        style={{ width: w, height: h, ...cardStyleCss({ ...cardStyle, shadow: false }, env.accent, !!isRoot) }}
      >
        <span className={cn('shrink-0 rounded-full', compact ? 'h-9 w-9' : 'h-12 w-12', SEX_TINT[person.sex] ?? 'bg-zinc-500/20')} style={{ boxShadow: `0 0 0 2px ${sexRing(person.sex)}` }} />
        <span className="mt-0.5 h-[6px] w-4/5 rounded-full bg-foreground/40" />
        <span className="h-[6px] w-3/5 rounded-full bg-foreground/40" />
        <span className="h-[5px] w-1/2 rounded-full bg-foreground/20" />
      </div>
    )
  }
  return (
    <button
      onClick={() => env.onSelectPerson(person.id)}
      onDoubleClick={() => env.onRecenter(person.id)}
      className={cn('relative flex flex-col items-center gap-1 border text-center transition-colors', cardStyle.bg === 'auto' && 'bg-card', compact ? 'px-1 py-1.5' : 'px-1.5 py-2', matched && 'bg-primary/10', dimmed && 'opacity-25')}
      style={{ width: w, height: h, ...cardStyleCss(cardStyle, env.accent, !!isRoot) }}
    >
      {kinNote && (
        <span title={kinNote} aria-label={kinNote} className="absolute left-1 top-1 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-white shadow">
          <Link2 className="h-2.5 w-2.5" />
        </span>
      )}
      {fsChange && (
        <span
          role="button"
          title={fsTitle}
          onClick={(e) => {
            e.stopPropagation()
            window.dispatchEvent(new CustomEvent('fs-open-sync', { detail: { personId: person.id } }))
          }}
          className="absolute right-1 top-1 z-10 flex h-4 w-4 cursor-pointer items-center justify-center rounded-full bg-emerald-500 text-white shadow hover:bg-emerald-600"
        >
          <TreeDeciduous className="h-2.5 w-2.5" />
        </span>
      )}
      <div className="rounded-full" style={{ boxShadow: `0 0 0 2px ${sexRing(person.sex)}` }}>
        <PersonAvatar personId={person.id} name={display} sex={person.sex} noPhoto={lod !== 'full'} className={compact ? 'h-9 w-9 text-xs' : 'h-12 w-12 text-sm'} />
      </div>
      <div className="w-full min-w-0 leading-tight">
        <p title={display} className={cn('font-semibold', compact ? 'text-[10px]' : 'text-[11px]')} style={{ ...clamp2, ...labelStyle(labelStrength, compact ? 10 : 11) }}>{display}</p>
        <p className={cn('truncate text-muted-foreground', compact ? 'text-[9px]' : 'text-[10px]')}>{lifespan(person, env.living, env.deceased)}</p>
      </div>
    </button>
  )
})

// =============================================================================
//  A small unit = a person + (optional, line-less) spouse + an optional ▾.
// =============================================================================
const sameSmall = (
  a: { s: SmallNode; open: boolean; loading: boolean; env: PortraitEnv },
  b: { s: SmallNode; open: boolean; loading: boolean; env: PortraitEnv }
): boolean =>
  a.s.key === b.s.key &&
  a.s.x === b.s.x &&
  a.s.y === b.s.y &&
  a.s.person === b.s.person &&
  a.s.spouse === b.s.spouse &&
  a.s.hasChildren === b.s.hasChildren &&
  a.s.coupleId === b.s.coupleId &&
  a.s.isSibling === b.s.isSibling &&
  a.open === b.open &&
  a.loading === b.loading &&
  a.env === b.env

const SmallUnit = memo(function SmallUnit({
  s, open, loading, env
}: {
  s: SmallNode
  open: boolean
  loading: boolean
  env: PortraitEnv
}): JSX.Element {
  const { t } = useTranslation()
  const lod = useTreeLod()
  // Animate in only when just revealed (not when panned into view).
  const [pop] = useState(() => isFresh(env.fresh.current, s.key))
  const w = unitW(!!s.spouse)
  const onToggle = s.isSibling
    ? () => env.toggleSibDown(s.person.id)
    : s.hasChildren && s.coupleId
      ? () => env.toggleDescOpen(s.coupleId!)
      : null
  return (
    <div className={cn('absolute z-[5]', pop && 'tm-tree-pop')} style={{ left: Math.round(s.x - w / 2), top: Math.round(s.y) }}>
      <div className="relative" style={{ width: w }}>
        <div className="flex" style={{ gap: SIBPAIR_GAP }}>
          <UprightPerson person={s.person} compact env={env} />
          {s.spouse && <UprightPerson person={s.spouse} compact env={env} />}
        </div>
        {onToggle && lod !== 'mini' && (
          <button onClick={(e) => { e.stopPropagation(); onToggle() }} title={t('tree.expandDescendants')}
            className={cn('absolute -bottom-2 left-1/2 z-20 -translate-x-1/2', TINY, open ? 'border-primary/50 text-primary' : 'border-border text-muted-foreground hover:text-primary')}>
            {loading ? <span className="text-[9px]">…</span> : open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
        )}
      </div>
    </div>
  )
}, sameSmall)

// =============================================================================
//  A couple = two upright tiles + tiny per-side toggles + spouse switch
// =============================================================================
interface FsCoupleProps {
  node: Node
  isRoot: boolean
  fatherExpanded: boolean
  motherExpanded: boolean
  /** The descendant (downward) toggle — only on the proband couple. */
  descToggle: boolean
  descOpen: boolean
  descLoading: boolean
  env: PortraitEnv
}
const sameCouple = (a: FsCoupleProps, b: FsCoupleProps): boolean =>
  a.node.couple === b.node.couple &&
  a.node.x === b.node.x &&
  a.node.y === b.node.y &&
  a.node.uid === b.node.uid &&
  a.node.slotId === b.node.slotId &&
  a.node.sibsL.length === b.node.sibsL.length &&
  a.node.sibsR.length === b.node.sibsR.length &&
  a.node.leftOpen === b.node.leftOpen &&
  a.node.rightOpen === b.node.rightOpen &&
  a.isRoot === b.isRoot &&
  a.fatherExpanded === b.fatherExpanded &&
  a.motherExpanded === b.motherExpanded &&
  a.descToggle === b.descToggle &&
  a.descOpen === b.descOpen &&
  a.descLoading === b.descLoading &&
  a.env === b.env

const FsCouple = memo(function FsCouple({
  node, isRoot, fatherExpanded, motherExpanded, descToggle, descOpen, descLoading, env
}: FsCoupleProps): JSX.Element {
  const { t } = useTranslation()
  const lod = useTreeLod()
  const [pop] = useState(() => isFresh(env.fresh.current, node.uid))
  const [addSide, setAddSide] = useState<'father' | 'mother' | null>(null)
  const [switchSide, setSwitchSide] = useState<'father' | 'mother' | null>(null)
  const { couple } = node
  const hCx = TILE_W / 2
  const wCx = COUPLE_W - TILE_W / 2
  const familyId = couple.familyId
  const { onAddSpouse } = env
  const addHusband = useMemo(() => (familyId ? () => onAddSpouse(familyId, 'husband') : undefined), [familyId, onAddSpouse])
  const addWife = useMemo(() => (familyId ? () => onAddSpouse(familyId, 'wife') : undefined), [familyId, onAddSpouse])

  // Plain render helpers (not components): defined inside the card they would be
  // a NEW component type on every render, remounting the buttons each time.
  const parentToggle = (side: 'father' | 'mother', cx: number): JSX.Element | null => {
    const has = side === 'father' ? !!couple.fatherParents : !!couple.motherParents
    const person = side === 'father' ? couple.primary : couple.partner
    const expanded = side === 'father' ? fatherExpanded : motherExpanded
    if (has) {
      return (
        <button onClick={() => env.toggleAncSide(couple, side)} title={expanded ? t('tree.collapse') : side === 'father' ? t('tree.paternalLine') : t('tree.maternalLine')}
          className={cn('absolute -top-2 z-10 -translate-x-1/2', TINY, side === 'father' ? 'border-sky-500/50 text-sky-500 hover:bg-sky-500/10' : 'border-pink-500/50 text-pink-500 hover:bg-pink-500/10')} style={{ left: cx }}>
          <ChevronUp className={cn('h-3 w-3 transition-transform', expanded && 'rotate-180')} />
        </button>
      )
    }
    if (!person) return null
    return (
      <div className="absolute -top-2 z-20 -translate-x-1/2" style={{ left: cx }}>
        <button onClick={() => setAddSide((v) => (v === side ? null : side))} title={t('tree.addParentFor', { name: person.name })} className={cn(TINY, 'border-dashed border-primary/60 text-primary hover:bg-primary hover:text-primary-foreground')}>
          <Plus className="h-3 w-3" />
        </button>
        {addSide === side && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setAddSide(null)} />
            <div className="glass-strong absolute left-1/2 top-6 z-50 w-40 -translate-x-1/2 overflow-hidden rounded-2xl p-1 text-card-foreground">
              <button onClick={() => { env.onAddParent(person.id, 'M'); setAddSide(null) }} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-accent"><UserPlus className="h-3.5 w-3.5 text-sky-500" /> {t('tree.addFather')}</button>
              <button onClick={() => { env.onAddParent(person.id, 'F'); setAddSide(null) }} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-accent"><UserPlus className="h-3.5 w-3.5 text-pink-500" /> {t('tree.addMother')}</button>
            </div>
          </>
        )}
      </div>
    )
  }

  const switchBtn = (side: 'father' | 'mother', cx: number): JSX.Element | null => {
    const person = side === 'father' ? couple.primary : couple.partner
    const unions = side === 'father' ? couple.primaryUnions : couple.partnerUnions
    if (!person || unions.length < 2) return null
    return (
      <div className="absolute z-20 -translate-x-1/2" style={{ left: cx, top: CPL_H - 8 }}>
        <button onClick={() => setSwitchSide((v) => (v === side ? null : side))} title={t('tree.switchUnion')} className={cn(TINY, 'border-amber-500/50 text-amber-500 hover:bg-amber-500/10')}>
          <Users className="h-3 w-3" />
        </button>
        {switchSide === side && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setSwitchSide(null)} />
            <div className="glass-strong absolute left-1/2 top-6 z-50 w-52 -translate-x-1/2 overflow-hidden rounded-2xl p-1 text-card-foreground">
              <p className="truncate px-2 py-1 text-[10px] uppercase tracking-wide text-muted-foreground">{t('tree.switchUnion')}</p>
              {unions.map((u) => (
                <button key={u.familyId} onClick={() => { env.switchInPlace(node.slotId, person.id, u.familyId); setSwitchSide(null) }}
                  className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-accent', u.familyId === couple.familyId && 'bg-accent/60')}>
                  <Users className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="flex-1 truncate">{formatName(u.spouseGiven, u.spouseSurname) || u.spouseName}</span>
                  {u.familyId === couple.familyId && <span className="text-[9px] text-primary">●</span>}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    )
  }

  return (
    <div className={cn('absolute', pop && 'tm-tree-pop')}
      style={{ width: COUPLE_W, left: Math.round(node.x - COUPLE_W / 2), top: Math.round(node.y), height: CPL_H, zIndex: addSide || switchSide ? 50 : undefined }}>
      <div className="absolute top-7 z-0 h-px" style={{ left: hCx, width: wCx - hCx, background: 'hsl(var(--border))' }} />
      <div className="relative z-[1] flex items-start" style={{ gap: TILE_GAP }}>
        <UprightPerson person={couple.primary} isRoot={isRoot} env={env} onAddEmpty={addHusband} addLabel={t('tree.addFather')} />
        <UprightPerson person={couple.partner} isRoot={isRoot} env={env} onAddEmpty={addWife} addLabel={t('tree.addMother')} />
      </div>
      {/* Controls are a few pixels big when zoomed far out — left out there. */}
      {lod !== 'mini' && (
        <>
          {parentToggle('father', hCx)}
          {parentToggle('mother', wCx)}
          {switchBtn('father', hCx)}
          {switchBtn('mother', wCx)}
          {node.sibsL.length > 0 && (
            <button onClick={() => env.toggleSibSide(couple, 'father')} title={t('tree.expandSiblings')}
              className={cn('absolute top-7 z-10 -translate-y-1/2', TINY, node.leftOpen ? 'border-sky-500/60 text-sky-600' : 'border-border text-muted-foreground hover:text-sky-600')} style={{ left: -10 }}>
              <ChevronLeft className="h-3 w-3" />
            </button>
          )}
          {node.sibsR.length > 0 && (
            <button onClick={() => env.toggleSibSide(couple, 'mother')} title={t('tree.expandSiblings')}
              className={cn('absolute top-7 z-10 -translate-y-1/2', TINY, node.rightOpen ? 'border-pink-500/60 text-pink-600' : 'border-border text-muted-foreground hover:text-pink-600')} style={{ left: COUPLE_W - 8 }}>
              <ChevronRight className="h-3 w-3" />
            </button>
          )}
          {/* Descendants (downward) — the proband's children/grandchildren. */}
          {descToggle && (
            <button onClick={env.toggleRootDesc} title={t('tree.expandDescendants')}
              className={cn('absolute z-20 -translate-x-1/2', TINY, descOpen ? 'border-emerald-500/60 text-emerald-600' : 'border-border text-muted-foreground hover:text-emerald-600')} style={{ left: COUPLE_W / 2, top: CPL_H - 2 }}>
              {descLoading ? <span className="text-[9px] leading-none">…</span> : <ChevronDown className={cn('h-3 w-3 transition-transform', descOpen && 'rotate-180')} />}
            </button>
          )}
        </>
      )}
    </div>
  )
}, sameCouple)

// =============================================================================
//  The drawn chart — only what lies in the render window. Cards outside it are
//  not mounted; the connectors in view are a handful of paths (one per colour /
//  dash style) instead of an element per line.
// =============================================================================
const PortraitCanvas = memo(function PortraitCanvas({
  nodes, small, links, width, height, rootId, rootProbandPid, ancExpanded, sibDown, sibLoading, descOpen,
  env, accent, connectorOpacity, connectorWidth, filter
}: {
  nodes: Node[]
  small: SmallNode[]
  links: Link[]
  width: number
  height: number
  rootId: string
  rootProbandPid: string
  ancExpanded: Set<string>
  sibDown: Map<string, PedigreeCouple | null>
  sibLoading: Set<string>
  descOpen: Set<string>
  env: PortraitEnv
  accent: string
  connectorOpacity: number
  connectorWidth: number
  filter?: string
}): JSX.Element {
  const win = useTreeWindow()
  const fresh = env.fresh.current
  const visNodes = useMemo(
    () => (win ? nodes.filter((n) => inWindow(win, n.x - COUPLE_W / 2, n.y, n.x + COUPLE_W / 2, n.y + CPL_H)) : []),
    [nodes, win]
  )
  const visSmall = useMemo(
    () =>
      win
        ? small.filter((s) => {
            const w = unitW(!!s.spouse)
            return inWindow(win, s.x - w / 2, s.y - 18, s.x + w / 2, s.y + SIBC_H)
          })
        : [],
    [small, win]
  )
  const groups = useMemo(() => {
    const m = new Map<string, { stroke: string; dashed: boolean; old: string[]; now: string[] }>()
    if (win)
      for (const l of links) {
        const x0 = Math.min(l.x1, l.x2) - LINK_PAD
        const y0 = Math.min(l.y1, l.y2) - LINK_PAD
        const x1 = Math.max(l.x1, l.x2) + LINK_PAD
        const y1 = Math.max(l.y1, l.y2) + LINK_PAD
        if (!inWindow(win, x0, y0, x1, y1)) continue
        const stroke = l.stroke ?? accent
        const key = `${stroke}|${l.dashed ? 1 : 0}`
        let g = m.get(key)
        if (!g) {
          g = { stroke, dashed: !!l.dashed, old: [], now: [] }
          m.set(key, g)
        }
        ;(fresh.ids.has(l.id) ? g.now : g.old).push(l.d ?? '')
      }
    return [...m.entries()]
  }, [links, win, fresh, accent])
  return (
    <div className="relative" style={{ width, height, filter }}>
      <svg className="absolute inset-0 overflow-visible" width={width} height={height}>
        {groups.map(([key, g]) => (
          <g key={key} fill="none" stroke={g.stroke} strokeOpacity={connectorOpacity} strokeWidth={connectorWidth} strokeDasharray={g.dashed ? '6 5' : undefined}>
            {g.old.length > 0 && <path d={g.old.join(' ')} />}
            {g.now.length > 0 && <path key={fresh.at} className="tm-tree-fade" d={g.now.join(' ')} />}
          </g>
        ))}
      </svg>

      {visNodes.map((n) => {
        const isRoot = n.couple.id === rootId || n.slotId === rootId
        return (
          <FsCouple key={n.uid} node={n} isRoot={isRoot} env={env}
            fatherExpanded={ancExpanded.has(`${n.couple.id}|f`)} motherExpanded={ancExpanded.has(`${n.couple.id}|m`)}
            descToggle={isRoot && !!rootProbandPid}
            descOpen={!!rootProbandPid && sibDown.has(rootProbandPid)}
            descLoading={!!rootProbandPid && sibLoading.has(rootProbandPid)} />
        )
      })}

      {visSmall.map((s) => (
        <SmallUnit key={s.key} s={s} env={env}
          open={s.isSibling ? sibDown.has(s.person.id) : !!s.coupleId && descOpen.has(s.coupleId)}
          loading={s.isSibling && sibLoading.has(s.person.id)} />
      ))}
    </div>
  )
})

/** A ref always holding the latest value — lets stable callbacks reach fresh state. */
function useLatest<T>(value: T): MutableRefObject<T> {
  const ref = useRef(value)
  ref.current = value
  return ref
}

// =============================================================================
//  The chart
// =============================================================================
export function PortraitChart({
  root, probandId, issueIds: _issueIds, onSelectPerson, onRecenter, onAddParent,
  onAddChild: _onAddChild, onAddSpouse, onSwitchUnion: _onSwitchUnion,
  fetchUnionCouple, fetchPersonDescendants, layout, highlightIds, kinshipNotes, refitSignal
}: {
  root: PedigreeCouple
  probandId?: string
  issueIds: Set<string>
  onSelectPerson: (id: string) => void
  onRecenter: (id: string) => void
  onAddParent: (childId: string, sex: Sex) => void
  onAddChild: (familyId: string) => void
  onAddSpouse: (familyId: string, role: 'husband' | 'wife') => void
  onSwitchUnion: (personId: string, familyId: string) => void
  fetchUnionCouple: (familyId: string) => Promise<PedigreeCouple | null>
  fetchPersonDescendants: (personId: string, familyId?: string) => Promise<PedigreeCouple | null>
  layout: PedigreeLayout
  highlightIds?: Set<string>
  kinshipNotes?: Map<string, string>
  refitSignal?: number
}): JSX.Element {
  const { t } = useTranslation()
  const rootSides = (): Set<string> => {
    const s = new Set<string>()
    if (root.fatherParents) s.add(`${root.id}|f`)
    if (root.motherParents) s.add(`${root.id}|m`)
    return s
  }
  const [ancExpanded, setAncExpanded] = useState<Set<string>>(rootSides)
  const [sibSides, setSibSides] = useState<Set<string>>(new Set())
  const [overrides, setOverrides] = useState<Map<string, PedigreeCouple>>(new Map())
  const [overrideBlood, setOverrideBlood] = useState<Map<string, string>>(new Map())
  const [sibDown, setSibDown] = useState<Map<string, PedigreeCouple | null>>(new Map())
  const [sibLoading, setSibLoading] = useState<Set<string>>(new Set())
  const [descOpen, setDescOpen] = useState<Set<string>>(new Set())
  // A bulk expansion must not reopen branches after a newer navigation action.
  const expandRequest = useRef(0)
  const expandLoading = useRef<string | null>(null)
  const rootContext = useLatest(JSON.stringify([root.id, probandId]))
  const cancelExpandAll = (): void => {
    expandRequest.current++
    const loadingId = expandLoading.current
    expandLoading.current = null
    if (loadingId) setSibLoading((prev) => {
      const next = new Set(prev)
      next.delete(loadingId)
      return next
    })
  }

  useEffect(() => () => {
    expandRequest.current++
    expandLoading.current = null
  }, [])

  const [camera, setCamera] = useState<{ kind: 'fit' | 'focus'; id: string; tick: number }>(() => ({ kind: 'fit', id: root.id, tick: 0 }))
  const fitCamera = (): void => setCamera((c) => ({ kind: 'fit', id: root.id, tick: c.tick + 1 }))
  const focusCamera = (id: string): void => setCamera((c) => ({ kind: 'focus', id, tick: c.tick + 1 }))

  useEffect(() => {
    cancelExpandAll()
    setAncExpanded(rootSides())
    setSibSides(new Set())
    setOverrides(new Map())
    setOverrideBlood(new Map())
    setSibDown(new Map())
    setSibLoading(new Set())
    setDescOpen(new Set())
    setCamera((c) => ({ kind: 'fit', id: root.id, tick: c.tick + 1 }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root.id, probandId])

  const rootIdRef = useRef(root.id)
  rootIdRef.current = root.id
  const firstRefit = useRef(true)
  useEffect(() => {
    if (firstRefit.current) { firstRefit.current = false; return }
    setCamera((c) => ({ kind: 'fit', id: rootIdRef.current, tick: c.tick + 1 }))
  }, [refitSignal])

  const { nodes, small, links, width, height } = useMemo(() => {
    const rowH = layout.rowGap
    const GAP = Math.max(24, layout.colGap * 0.1)
    const SEP = 18
    const resolve = (c: PedigreeCouple): PedigreeCouple => overrides.get(c.id) ?? c

    const sidesOf = (c: PedigreeCouple) => {
      const sibsL = c.fatherParents ? c.fatherParents.children.filter((k) => k.id !== c.primary?.id) : []
      const sibsR = c.motherParents ? c.motherParents.children.filter((k) => k.id !== c.partner?.id) : []
      const leftOpen = sibSides.has(`${c.id}|f`) && sibsL.length > 0
      const rightOpen = sibSides.has(`${c.id}|m`) && sibsR.length > 0
      return { sibsL, sibsR, leftOpen, rightOpen }
    }

    // Subtree widths, each computed ONCE: placing a couple needs its parents'
    // widths, and without the cache every level re-measured its whole subtree
    // again (quadratic on a fully opened tree).
    const widthOf = new Map<PedigreeCouple, number>()
    const measure = (orig: PedigreeCouple): number => {
      const hit = widthOf.get(orig)
      if (hit !== undefined) return hit
      const c = resolve(orig)
      const { sibsL, sibsR, leftOpen, rightOpen } = sidesOf(c)
      const leftW = leftOpen ? sibsL.reduce((s, p) => s + unitW(!!p.spouse) + SIBC_GAP, 0) : 0
      const rightW = rightOpen ? sibsR.reduce((s, p) => s + unitW(!!p.spouse) + SIBC_GAP, 0) : 0
      const half = Math.max(COUPLE_W / 2 + leftW, COUPLE_W / 2 + rightW) + 8
      const fExp = ancExpanded.has(`${c.id}|f`) && c.fatherParents
      const mExp = ancExpanded.has(`${c.id}|m`) && c.motherParents
      let parentsW = 0
      if (fExp && mExp) parentsW = measure(c.fatherParents!) + GAP + measure(c.motherParents!)
      else if (fExp) parentsW = measure(c.fatherParents!)
      else if (mExp) parentsW = measure(c.motherParents!)
      const w = Math.max(half * 2, parentsW)
      widthOf.set(orig, w)
      return w
    }

    const nodes: Node[] = []
    const place = (orig: PedigreeCouple, gen: number, cx: number): void => {
      const c = resolve(orig)
      const { sibsL, sibsR, leftOpen, rightOpen } = sidesOf(c)
      nodes.push({ couple: c, slotId: orig.id, gen, x: cx, y: -gen * rowH, uid: '', sibsL, sibsR, leftOpen, rightOpen })
      const fExp = ancExpanded.has(`${c.id}|f`) && c.fatherParents
      const mExp = ancExpanded.has(`${c.id}|m`) && c.motherParents
      if (fExp && mExp) {
        const fw = measure(c.fatherParents!)
        const mw = measure(c.motherParents!)
        const total = fw + GAP + mw
        const left = cx - total / 2
        place(c.fatherParents!, gen + 1, left + fw / 2)
        place(c.motherParents!, gen + 1, left + fw + GAP + mw / 2)
      } else if (fExp) place(c.fatherParents!, gen + 1, cx)
      else if (mExp) place(c.motherParents!, gen + 1, cx)
    }
    place(root, 0, 0)

    const occN = new Map<string, number>()
    for (const n of nodes) { const i = occN.get(n.slotId) ?? 0; occN.set(n.slotId, i + 1); n.uid = i === 0 ? n.slotId : `${n.slotId}#${i}` }

    const small: SmallNode[] = []
    const links: Link[] = []
    const byCoupleId = new Map<string, Node>()
    for (const n of nodes) if (!byCoupleId.has(n.couple.id)) byCoupleId.set(n.couple.id, n)

    const occupied = new Map<number, [number, number][]>()
    const addOcc = (lev: number, lo: number, hi: number): void => { const a = occupied.get(lev) ?? []; a.push([lo, hi]); occupied.set(lev, a) }
    for (const n of nodes) addOcc(n.gen, n.x - COUPLE_W / 2, n.x + COUPLE_W / 2)

    // A child line rises, then FORKS into both parent tiles (FamilySearch style).
    // `dashTileX` (optional) marks a non-blood (switched, non-lineage) parent whose
    // branch of the fork is drawn dashed.
    const pushFork = (idp: string, stroke: string, childAnchors: number[], childTopY: number, parentTileXs: number[], parentBottomY: number, dashTileX?: number): void => {
      const centreX = parentTileXs.reduce((a, b) => a + b, 0) / parentTileXs.length
      const span = childTopY - parentBottomY
      const jY = parentBottomY + Math.max(14, Math.min(30, Math.abs(span) * 0.35))
      // one rounded branch per parent tile (so a non-blood side can be dashed)
      parentTileXs.forEach((px, i) => {
        const dashed = dashTileX != null && Math.abs(px - dashTileX) < 1
        links.push({ id: `${idp}-fk${i}`, x1: centreX, y1: jY, x2: px, y2: parentBottomY, elbow: false, fork: true, stroke, dashed })
      })
      childAnchors.forEach((cx, i) => links.push({ id: `${idp}-st${i}`, x1: cx, y1: childTopY, x2: centreX, y2: jY, elbow: true, stroke }))
    }
    // The dashed (non-blood) tile x of a switched parent couple, if any. When the
    // shown couple IS the original lineage family (id === slot), nothing is dashed.
    const dashTileOf = (p: Node): number | undefined => {
      if (p.couple.id === p.slotId) return undefined
      const bloodId = overrideBlood.get(p.slotId)
      if (!bloodId || !p.couple.primary || !p.couple.partner) return undefined
      const fX = p.x - COUPLE_W / 2 + TILE_W / 2
      const mX = p.x + COUPLE_W / 2 - TILE_W / 2
      if (p.couple.primary.id === bloodId) return mX
      if (p.couple.partner.id === bloodId) return fX
      return undefined
    }
    const tilesOfNode = (p: Node): number[] => {
      const fX = p.x - COUPLE_W / 2 + TILE_W / 2
      const mX = p.x + COUPLE_W / 2 - TILE_W / 2
      const arr: number[] = []
      if (p.couple.primary) arr.push(fX)
      if (p.couple.partner) arr.push(mX)
      return arr.length ? arr : [p.x]
    }

    // ---- pass B: sibling pairs (beside) + occupied + up-connectors ----
    const sibInfo: { node: Node; person: PedigreePerson; tiles: number[]; side: 'left' | 'right'; cardH: number }[] = []
    for (const n of nodes) {
      const top = n.y
      const hCenter = n.x - COUPLE_W / 2 + TILE_W / 2
      const wCenter = n.x + COUPLE_W / 2 - TILE_W / 2
      const fExp = ancExpanded.has(`${n.couple.id}|f`) && n.couple.fatherParents
      const mExp = ancExpanded.has(`${n.couple.id}|m`) && n.couple.motherParents

      const pack = (sibs: PedigreePerson[], side: 'left' | 'right'): number[] => {
        const blood: number[] = []
        let cursor = side === 'left' ? n.x - COUPLE_W / 2 : n.x + COUPLE_W / 2
        for (const s of sibs) {
          const hasSp = !!s.spouse
          const uw = unitW(hasSp)
          const cx = side === 'left' ? cursor - SIBC_GAP - uw / 2 : cursor + SIBC_GAP + uw / 2
          cursor = side === 'left' ? cursor - SIBC_GAP - uw : cursor + SIBC_GAP + uw
          blood.push(bloodCx(cx, hasSp))
          small.push({ key: `s-${n.uid}-${s.id}`, person: s, spouse: s.spouse ?? null, x: cx, y: top, hasChildren: true, isSibling: true })
          addOcc(n.gen, cx - uw / 2, cx + uw / 2)
          sibInfo.push({ node: n, person: s, tiles: tilesOf(cx, hasSp), side, cardH: SIBC_H })
        }
        return blood
      }

      const leftBlood = n.leftOpen ? pack(n.sibsL, 'left') : null
      if (fExp) {
        const p = byCoupleId.get(resolve(n.couple.fatherParents!).id)
        if (p) pushFork(`f-${n.uid}`, '#0ea5e9', [hCenter, ...(leftBlood ?? [])], top, tilesOfNode(p), p.y + CPL_H, dashTileOf(p))
      } else if (leftBlood) {
        const busY = top - 16
        const all = [hCenter, ...leftBlood]
        links.push({ id: `fbus-${n.uid}`, x1: Math.min(...all), y1: busY, x2: Math.max(...all), y2: busY, elbow: false, stroke: '#0ea5e9' })
        all.forEach((cx, i) => links.push({ id: `fbd-${n.uid}-${i}`, x1: cx, y1: busY, x2: cx, y2: top, elbow: false, stroke: '#0ea5e9' }))
      }

      const rightBlood = n.rightOpen ? pack(n.sibsR, 'right') : null
      if (mExp) {
        const q = byCoupleId.get(resolve(n.couple.motherParents!).id)
        if (q) pushFork(`m-${n.uid}`, '#f43f5e', [wCenter, ...(rightBlood ?? [])], top, tilesOfNode(q), q.y + CPL_H, dashTileOf(q))
      } else if (rightBlood) {
        const busY = top - 16
        const all = [wCenter, ...rightBlood]
        links.push({ id: `mbus-${n.uid}`, x1: Math.min(...all), y1: busY, x2: Math.max(...all), y2: busY, elbow: false, stroke: '#f43f5e' })
        all.forEach((cx, i) => links.push({ id: `mbd-${n.uid}-${i}`, x1: cx, y1: busY, x2: cx, y2: top, elbow: false, stroke: '#f43f5e' }))
      }
    }

    // The proband's OWN descendants (the starting person's children, grandchildren
    // …) use the very same downward machinery as siblings — just anchored under the
    // full-height root couple instead of a small sibling card.
    const rootNode = nodes.find((n) => n.slotId === root.id)
    const probandPid = probandId ?? root.primary?.id ?? root.partner?.id ?? null
    const probandPerson = probandPid && root.partner?.id === probandPid ? root.partner : root.primary
    if (rootNode && probandPid && probandPerson) {
      const hCenter = rootNode.x - COUPLE_W / 2 + TILE_W / 2
      const wCenter = rootNode.x + COUPLE_W / 2 - TILE_W / 2
      sibInfo.push({
        node: rootNode,
        person: { ...probandPerson, id: probandPid },
        tiles: root.partner ? [hCenter, wCenter] : [hCenter],
        side: 'right',
        cardH: CPL_H
      })
    }

    // ---- pass C: descendant subtrees of OPENED siblings + the proband ----
    for (const info of sibInfo) {
      const fc = sibDown.get(info.person.id)
      if (!fc || !fc.descendants.length) continue
      const gen = info.node.gen

      let leafX = 0
      const cards: { couple: PedigreeCouple; dx: number; rel: number }[] = []
      const forks: { ptiles: number[]; prel: number; crel: number; childBlood: number[] }[] = []
      const rec = (couple: PedigreeCouple, rel: number): number => {
        const hasSp = !!couple.partner
        const w = unitW(hasSp)
        const open = descOpen.has(couple.id) && couple.descendants.length > 0
        let dx: number
        if (open) {
          // Lay out the children first; the parent card centres over them. BUT a
          // wide couple (a pair, 166px) over a narrow set of children can stick
          // out past the subtree it occupies and overlap a NEIGHBOUR at the same
          // level. So reserve the couple's OWN width on both sides.
          const startX = leafX
          const cardStart = cards.length
          const forkStart = forks.length
          const cds = couple.descendants.map((ch) => rec(ch, rel - 1))
          dx = (Math.min(...cds) + Math.max(...cds)) / 2
          // Left overflow → shift this whole subtree (its cards + forks + the
          // children dx used below) right so the couple no longer sticks out left.
          const leftOverflow = startX - (dx - w / 2)
          if (leftOverflow > 0) {
            for (let i = cardStart; i < cards.length; i++) cards[i].dx += leftOverflow
            for (let i = forkStart; i < forks.length; i++) {
              forks[i].ptiles = forks[i].ptiles.map((d) => d + leftOverflow)
              forks[i].childBlood = forks[i].childBlood.map((d) => d + leftOverflow)
            }
            for (let i = 0; i < cds.length; i++) cds[i] += leftOverflow
            dx += leftOverflow
          }
          forks.push({ ptiles: tilesOf(dx, hasSp), prel: rel, crel: rel - 1, childBlood: couple.descendants.map((ch, i) => bloodCx(cds[i], !!ch.partner)) })
          // Right overflow → advance leafX past the couple's right edge so the
          // next sibling/leaf cannot land on top of it.
          leafX = Math.max(leafX, dx + w / 2 + SIBC_GAP)
        } else {
          dx = leafX + w / 2
          leafX += w + SIBC_GAP
        }
        cards.push({ couple, dx, rel })
        return dx
      }
      const topRaw = fc.descendants.map((ch) => ({ dx: rec(ch, -1), hasSp: !!ch.partner }))
      if (!cards.length) continue

      let lo = Infinity
      let hi = -Infinity
      for (const c of cards) {
        if (c.dx < lo) lo = c.dx
        if (c.dx > hi) hi = c.dx
      }
      const centre = (lo + hi) / 2
      cards.forEach((c) => (c.dx -= centre))
      forks.forEach((f) => { f.ptiles = f.ptiles.map((d) => d - centre); f.childBlood = f.childBlood.map((d) => d - centre) })
      topRaw.forEach((tc) => (tc.dx -= centre))

      const bandMap = new Map<number, [number, number]>()
      for (const c of cards) {
        const w = unitW(!!c.couple.partner)
        const lo = c.dx - w / 2
        const hi = c.dx + w / 2
        const cur = bandMap.get(c.rel)
        if (!cur) bandMap.set(c.rel, [lo, hi])
        else { cur[0] = Math.min(cur[0], lo); cur[1] = Math.max(cur[1], hi) }
      }
      const present = [...bandMap.entries()].map(([rel, [lo, hi]]) => ({ lev: gen + rel, lo, hi }))

      const anchorX = (info.tiles.reduce((a, b) => a + b, 0) / info.tiles.length)
      let S = 0
      for (let it = 0; it < 120; it++) {
        let push = 0
        for (const b of present) {
          const occ = occupied.get(b.lev) ?? []
          const a1 = anchorX + S + b.lo
          const a2 = anchorX + S + b.hi
          for (const [olo, ohi] of occ) {
            if (a1 < ohi + SEP && a2 > olo - SEP) {
              if (info.side === 'right') push = Math.max(push, ohi + SEP - a1)
              else push = Math.min(push, olo - SEP - a2)
            }
          }
        }
        if (Math.abs(push) < 0.5) break
        S += push
      }
      for (const b of present) addOcc(b.lev, anchorX + S + b.lo, anchorX + S + b.hi)

      for (const c of cards) {
        small.push({ key: `d-${info.person.id}-${c.couple.id}`, person: c.couple.primary!, spouse: c.couple.partner, x: anchorX + S + c.dx, y: -(gen + c.rel) * rowH, coupleId: c.couple.id, hasChildren: c.couple.descendants.length > 0, isSibling: false })
      }
      // sibling → its children (fork into the sibling pair)
      pushFork(`dt-${info.person.id}`, 'hsl(var(--border))', topRaw.map((tc) => anchorX + S + bloodCx(tc.dx, tc.hasSp)), -(gen - 1) * rowH, info.tiles, info.node.y + info.cardH)
      // deeper descendant generations
      for (const f of forks) {
        pushFork(`df-${info.person.id}-${f.prel}-${f.ptiles[0]}`, 'hsl(var(--border))', f.childBlood.map((d) => anchorX + S + d), -(gen + f.crel) * rowH, f.ptiles.map((d) => anchorX + S + d), -(gen + f.prel) * rowH + SIBC_H)
      }
    }

    // ---- bounds over EVERYTHING, then offset ----
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (const n of nodes) { minX = Math.min(minX, n.x - COUPLE_W / 2); maxX = Math.max(maxX, n.x + COUPLE_W / 2); minY = Math.min(minY, n.y); maxY = Math.max(maxY, n.y + CPL_H) }
    for (const s of small) { const w = unitW(!!s.spouse); minX = Math.min(minX, s.x - w / 2); maxX = Math.max(maxX, s.x + w / 2); minY = Math.min(minY, s.y - 18); maxY = Math.max(maxY, s.y + SIBC_H) }
    for (const l of links) { minX = Math.min(minX, l.x1, l.x2); maxX = Math.max(maxX, l.x1, l.x2); minY = Math.min(minY, l.y1, l.y2); maxY = Math.max(maxY, l.y1, l.y2) }
    const offX = -minX + PAD
    const offY = -minY + PAD
    nodes.forEach((n) => { n.x += offX; n.y += offY })
    small.forEach((s) => { s.x += offX; s.y += offY })
    for (const l of links) {
      l.x1 += offX; l.x2 += offX; l.y1 += offY; l.y2 += offY
      l.d = l.fork ? forkPath(l.x1, l.y1, l.x2, l.y2) : l.elbow ? velbow(l.x1, l.y1, l.x2, l.y2) : `M ${l.x1} ${l.y1} L ${l.x2} ${l.y2}`
    }

    return { nodes, small, links, width: maxX - minX + PAD * 2, height: maxY - minY + PAD * 2 }
  }, [root, probandId, ancExpanded, sibSides, overrides, overrideBlood, sibDown, descOpen, layout.colGap, layout.rowGap])

  // What this layout revealed — those cards/connectors animate in.
  const allIds = useMemo(() => {
    const s = new Set<string>()
    for (const n of nodes) s.add(n.uid)
    for (const x of small) s.add(x.key)
    for (const l of links) s.add(l.id)
    return s
  }, [nodes, small, links])
  const fresh = useFreshIds(allIds)

  // ---- interactions ----------------------------------------------------------
  const toggleAncSide = (couple: PedigreeCouple, side: 'father' | 'mother'): void => {
    cancelExpandAll()
    focusCamera(couple.id)
    const key = `${couple.id}|${side === 'father' ? 'f' : 'm'}`
    setAncExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
        const prune = (c: PedigreeCouple | null): void => {
          if (!c) return
          const r = overrides.get(c.id) ?? c
          next.delete(`${r.id}|f`); next.delete(`${r.id}|m`); prune(r.fatherParents); prune(r.motherParents)
        }
        prune(side === 'father' ? couple.fatherParents : couple.motherParents)
      } else next.add(key)
      return next
    })
  }
  const toggleSibSide = (couple: PedigreeCouple, side: 'father' | 'mother'): void => {
    cancelExpandAll()
    focusCamera(couple.id)
    const key = `${couple.id}|${side === 'father' ? 'f' : 'm'}`
    setSibSides((prev) => { const next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); return next })
  }
  // Switch shows the chosen spouse IN the couple tile (replacing the displayed
  // partner). `personId` is the person we keep (the blood ancestor) → the other
  // tile's fork is drawn dashed (non-lineage spouse).
  // When the proband's OWN union is switched at the root, the descendants shown
  // downward (fetched separately from the couple card) must follow to the chosen
  // marriage's children — otherwise a switched 2nd spouse keeps the 1st's kids.
  const syncProbandDescendants = async (
    slotId: string,
    personId: string,
    familyId?: string
  ): Promise<void> => {
    if (slotId !== root.id || personId !== rootProbandPid || !sibDown.has(rootProbandPid)) return
    const kids = await fetchPersonDescendants(rootProbandPid, familyId)
    setSibDown((prev) => new Map(prev).set(rootProbandPid, kids))
  }
  const switchInPlace = async (slotId: string, personId: string, familyId: string): Promise<void> => {
    cancelExpandAll()
    // Switching back to the original (blood) union → drop the override entirely,
    // so the lineage couple returns and its connectors go solid again.
    if (familyId === slotId) {
      setOverrides((prev) => {
        const n = new Map(prev)
        n.delete(slotId)
        return n
      })
      setOverrideBlood((prev) => {
        const n = new Map(prev)
        n.delete(slotId)
        return n
      })
      focusCamera(slotId)
      await syncProbandDescendants(slotId, personId, root.familyId ?? undefined)
      return
    }
    const fetched = await fetchUnionCouple(familyId)
    if (!fetched) return
    setOverrides((prev) => new Map(prev).set(slotId, fetched))
    setOverrideBlood((prev) => new Map(prev).set(slotId, personId))
    focusCamera(fetched.id)
    await syncProbandDescendants(slotId, personId, familyId)
  }
  // `familyId` (proband only) selects which union's children to show downward, so
  // switching to a later spouse reveals THAT marriage's descendants.
  const toggleSibDown = async (personId: string, familyId?: string): Promise<void> => {
    cancelExpandAll()
    focusCamera(personId)
    if (sibDown.has(personId)) { setSibDown((prev) => { const n = new Map(prev); n.delete(personId); return n }); return }
    setSibLoading((p) => new Set(p).add(personId))
    const fetched = await fetchPersonDescendants(personId, familyId)
    setSibLoading((p) => { const n = new Set(p); n.delete(personId); return n })
    setSibDown((prev) => new Map(prev).set(personId, fetched))
  }
  const toggleDescOpen = (coupleId: string): void => {
    cancelExpandAll()
    setDescOpen((prev) => { const n = new Set(prev); if (n.has(coupleId)) n.delete(coupleId); else n.add(coupleId); return n })
  }

  const collapseAll = (): void => {
    cancelExpandAll()
    fitCamera(); setAncExpanded(rootSides()); setSibSides(new Set()); setSibDown(new Map()); setDescOpen(new Set())
  }
  const probandIsPartner = !!(probandId && root.partner?.id === probandId)
  const probandParents = probandIsPartner ? root.motherParents : root.fatherParents
  // The proband person id — used to expand the starting person's own descendants.
  const rootProbandPid = probandId ?? root.primary?.id ?? root.partner?.id ?? ''
  // Which union is displayed at the root couple right now (after any spouse
  // switch) → the proband's descendants follow the shown marriage, not just the
  // first one, so a switched 2nd spouse shows THEIR children.
  const rootFamilyEff = (overrides.get(root.id) ?? root).familyId ?? undefined
  const expandLine = (side: 'father' | 'mother'): void => {
    cancelExpandAll()
    fitCamera()
    const s = new Set<string>()
    s.add(`${root.id}|${probandIsPartner ? 'm' : 'f'}`)
    let cur: PedigreeCouple | null = probandParents
    while (cur) { s.add(`${cur.id}|${side === 'father' ? 'f' : 'm'}`); cur = side === 'father' ? cur.fatherParents : cur.motherParents }
    setAncExpanded(s)
  }
  // Open EVERYTHING, like the landscape view: every ancestor on both sides of
  // every couple, as far as the data goes, plus the starting person's
  // descendants through all generations. (Siblings stay as they are — they are
  // side branches, opened one family at a time.)
  const expandAll = async (): Promise<void> => {
    cancelExpandAll()
    const request = expandRequest.current
    const context = rootContext.current
    const isCurrent = (): boolean => request === expandRequest.current && context === rootContext.current
    fitCamera()
    const anc = new Set<string>()
    const walk = (orig: PedigreeCouple | null): void => {
      if (!orig) return
      const c = overrides.get(orig.id) ?? orig
      if (c.fatherParents) { anc.add(`${c.id}|f`); walk(c.fatherParents) }
      if (c.motherParents) { anc.add(`${c.id}|m`); walk(c.motherParents) }
    }
    walk(root)
    setAncExpanded(anc)
    if (!rootProbandPid) return
    let down = sibDown.get(rootProbandPid)
    if (down === undefined) {
      expandLoading.current = rootProbandPid
      setSibLoading((p) => new Set(p).add(rootProbandPid))
      try {
        down = await fetchPersonDescendants(rootProbandPid, rootFamilyEff)
      } finally {
        if (isCurrent()) {
          expandLoading.current = null
          setSibLoading((p) => { const n = new Set(p); n.delete(rootProbandPid); return n })
        }
      }
      if (!isCurrent()) return
      setSibDown((prev) => new Map(prev).set(rootProbandPid, down ?? null))
    }
    const open = new Set<string>()
    const each = (c: PedigreeCouple): void => {
      if (!c.descendants.length) return
      open.add(c.id)
      c.descendants.forEach(each)
    }
    down?.descendants.forEach(each)
    setDescOpen(open)
    fitCamera() // the descendants arrived after the first frame — frame it all
  }

  // Stable entry points for the memoised cards; they always run the latest
  // handler (with the current state), without re-rendering every card.
  const handlers = useLatest({ toggleAncSide, toggleSibSide, switchInPlace, toggleSibDown, toggleDescOpen, rootProbandPid, rootFamilyEff })
  const env = useMemo<PortraitEnv>(
    () => ({
      accent: layout.accent,
      living: t('tree.living'),
      deceased: t('tree.deceased'),
      highlightIds,
      onSelectPerson,
      onRecenter,
      onAddParent,
      onAddSpouse,
      toggleAncSide: (c, s) => handlers.current.toggleAncSide(c, s),
      toggleSibSide: (c, s) => handlers.current.toggleSibSide(c, s),
      switchInPlace: (slotId, personId, familyId) => void handlers.current.switchInPlace(slotId, personId, familyId),
      toggleSibDown: (personId) => void handlers.current.toggleSibDown(personId),
      toggleDescOpen: (coupleId) => handlers.current.toggleDescOpen(coupleId),
      toggleRootDesc: () => void handlers.current.toggleSibDown(handlers.current.rootProbandPid, handlers.current.rootFamilyEff),
      fresh
    }),
    [layout.accent, t, highlightIds, onSelectPerson, onRecenter, onAddParent, onAddSpouse, handlers, fresh]
  )
  const cardStyle = useMemo<CardStyle>(
    () => ({ bg: layout.cardBg, border: layout.cardBorder, borderWidth: layout.cardBorderWidth, radius: layout.cardRadius, shadow: layout.cardShadow }),
    [layout.cardBg, layout.cardBorder, layout.cardBorderWidth, layout.cardRadius, layout.cardShadow]
  )

  const focusNode = camera.kind === 'focus' ? nodes.find((n) => n.couple.id === camera.id) : undefined

  return (
    <KinshipContext.Provider value={kinshipNotes ?? null}>
    <CardStyleContext.Provider value={cardStyle}>
    <div className="absolute inset-0" style={{ background: layout.background === 'auto' ? 'hsl(var(--background))' : layout.background }}>
      <div className="glass-subtle absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-0.5 rounded-xl p-1">
        <button onClick={() => void expandAll()} title={t('tree.expandAll')} className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"><Maximize2 className="h-3.5 w-3.5" /><span className="hidden xl:inline">{t('tree.expandAll')}</span></button>
        <button onClick={collapseAll} title={t('tree.collapseAll')} className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"><ChevronsDownUp className="h-3.5 w-3.5" /><span className="hidden xl:inline">{t('tree.collapseAll')}</span></button>
        <div className="mx-0.5 h-5 w-px bg-border" />
        <button onClick={() => expandLine('father')} title={t('tree.paternalLine')} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-sky-500 hover:bg-accent"><span className="text-sm leading-none">♂</span><span className="hidden lg:inline">{t('tree.paternalLine')}</span></button>
        <button onClick={() => expandLine('mother')} title={t('tree.maternalLine')} className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-pink-500 hover:bg-accent"><span className="text-sm leading-none">♀</span><span className="hidden lg:inline">{t('tree.maternalLine')}</span></button>
      </div>

      <PanZoom
        fitKey={camera.kind === 'fit' ? camera.tick : undefined}
        contentWidth={width}
        contentHeight={height}
        focusKey={camera.kind === 'focus' ? camera.tick : undefined}
        focusX={focusNode ? focusNode.x : undefined}
        focusY={focusNode ? focusNode.y + CPL_H / 2 : undefined}
      >
        <PortraitCanvas
          nodes={nodes}
          small={small}
          links={links}
          width={width}
          height={height}
          rootId={root.id}
          rootProbandPid={rootProbandPid}
          ancExpanded={ancExpanded}
          sibDown={sibDown}
          sibLoading={sibLoading}
          descOpen={descOpen}
          env={env}
          accent={layout.accent}
          connectorOpacity={layout.connectorOpacity}
          connectorWidth={layout.connectorWidth}
          filter={canvasFilter(layout)}
        />
      </PanZoom>
    </div>
    </CardStyleContext.Provider>
    </KinshipContext.Provider>
  )
}
