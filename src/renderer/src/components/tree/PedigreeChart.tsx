import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MutableRefObject,
  type ReactNode
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  FileText,
  Link2,
  Plus,
  TreeDeciduous,
  Users
} from 'lucide-react'
import { useAppStore } from '@/store/useAppStore'
import type { PedigreeCouple, PedigreePerson, Sex } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { CANVAS_INSET, CanvasFoot } from '@/components/layout/Canvas'
import { cn, formatName } from '@/lib/utils'
import { COUPLE_H, COUPLE_W, layoutPedigree, type CoupleBox, type CoupleLink } from '@/lib/pedigreeLayout'
import { usePedigreeSettings, labelStyle } from '@/store/usePedigreeSettings'
import { useDateFormat } from '@/hooks/useDateFormat'
import { BranchTools } from './BranchTools'
import {
  AddParentMenu,
  canvasFilter,
  cardStyleCss,
  ChartFrame,
  isFresh,
  lifespan,
  PAD,
  SEX_TINT,
  UnionMenu,
  useCardColor,
  useCardStyle,
  useFreshIds,
  useKinshipNote,
  type Fresh,
  type PedigreeLayout
} from './chart'
import { PanZoom, inWindow, useTreeLod, useTreeWindow, type TreeLod } from './PanZoom'

// Room around a connector for its width.
const LINK_PAD = 16

/** Inputs every card shares — ONE stable object, so a card re-renders only when
 *  its own data, flags, position or the zoom level change. */
interface CardEnv {
  accent: string
  issueIds: Set<string>
  highlightIds?: Set<string>
  living: string
  deceased: string
  onSelectPerson: (id: string) => void
  onRecenter: (id: string) => void
  onAddParent: (childId: string, sex: Sex) => void
  onAddChild: (familyId: string) => void
  onAddSpouse: (familyId: string, role: 'husband' | 'wife') => void
  onSwitchUnion: (personId: string, familyId: string) => void
  onToggleAnc: (couple: PedigreeCouple) => void
  onToggleDesc: (couple: PedigreeCouple) => void
  fresh: MutableRefObject<Fresh>
}

export function PedigreeChart({
  root,
  probandId,
  issueIds,
  onSelectPerson,
  onRecenter,
  onAddParent,
  onAddChild,
  onAddSpouse,
  onSwitchUnion,
  layout,
  highlightIds,
  cardColor,
  kinshipNotes,
  refitSignal,
  footEnd
}: {
  root: PedigreeCouple
  /** The focused start-person id (proband) — drives paternal/maternal line. */
  probandId?: string
  /** Person ids flagged by the sanity check — shown as a warning on the card. */
  issueIds: Set<string>
  onSelectPerson: (id: string) => void
  onRecenter: (id: string) => void
  /** Create a father (M) / mother (F) for the given child and re-fetch. */
  onAddParent: (childId: string, sex: Sex) => void
  /** Add a child to the given union family. */
  onAddChild: (familyId: string) => void
  /** Fill the empty husband/wife slot of an existing union family. */
  onAddSpouse: (familyId: string, role: 'husband' | 'wife') => void
  /** Re-root the tree on a person's alternate union (a different family tree). */
  onSwitchUnion: (personId: string, familyId: string) => void
  /** Display settings: generation/row spacing + accent color. */
  layout: PedigreeLayout
  /** The people the filter found: everybody else is dimmed. */
  highlightIds?: Set<string>
  /** Colour-coding: person id → card tint (or null). */
  cardColor?: (id: string) => string | null | undefined
  /** person id → unusual-marriage tooltip (consanguinity / step-sibling). */
  kinshipNotes?: Map<string, string>
  /** Bumped when the tree page is re-shown — re-fits the camera so a stale
   *  viewport (it can drift "scattered" while hidden) snaps cleanly back. */
  refitSignal?: number
  /** A tool at the right end of the bottom row. */
  footEnd?: ReactNode
}): JSX.Element {
  const { t } = useTranslation()
  // Ancestors expand to the RIGHT; descendants expand to the LEFT. Each direction
  // has its own strict 1-level expansion set, keyed by couple id.
  const [ancExpanded, setAncExpanded] = useState<Set<string>>(() => new Set([root.id]))
  const [descExpanded, setDescExpanded] = useState<Set<string>>(() => new Set())
  // Camera intent: 'fit' = reframe everything (new tree / bulk), 'focus' = pan
  // to follow the just-toggled node at the current zoom.
  const [camera, setCamera] = useState<{ kind: 'fit' | 'focus'; id: string; tick: number }>(() => ({
    kind: 'fit',
    id: root.id,
    tick: 0
  }))
  const fitCamera = (): void => setCamera((c) => ({ kind: 'fit', id: root.id, tick: c.tick + 1 }))

  // Auto-collapse cleanup: whenever the root (tree/context) changes, reset BOTH
  // expansion sets so a previously-opened descendant branch never "leaks" into
  // the next tree. Returning to a tree always starts neatly collapsed.
  useEffect(() => {
    setAncExpanded(new Set([root.id]))
    setDescExpanded(new Set())
    setCamera((c) => ({ kind: 'fit', id: root.id, tick: c.tick + 1 }))
  }, [root.id])

  // Re-fit when the tree page is shown again (refitSignal bumps). The expansion
  // sets are LEFT UNTOUCHED, so the tree re-frames cleanly without losing how it
  // was opened. The very first value (mount) is ignored — that fit already runs.
  const rootIdRef = useRef(root.id)
  rootIdRef.current = root.id
  const firstRefit = useRef(true)
  useEffect(() => {
    if (firstRefit.current) {
      firstRefit.current = false
      return
    }
    setCamera((c) => ({ kind: 'fit', id: rootIdRef.current, tick: c.tick + 1 }))
  }, [refitSignal])

  const { boxes, links, width, height } = useMemo(
    () =>
      layoutPedigree(root, {
        colGap: layout.colGap,
        rowGap: layout.rowGap,
        margin: PAD,
        opens: (couple, side) => (side === 'anc' ? ancExpanded : descExpanded).has(couple.id)
      }),
    [root, ancExpanded, descExpanded, layout.colGap, layout.rowGap]
  )

  // What this layout revealed — those cards/connectors animate in.
  const allIds = useMemo(() => {
    const s = new Set<string>()
    for (const b of boxes) s.add(b.uid)
    for (const l of links) s.add(l.id)
    return s
  }, [boxes, links])
  const fresh = useFreshIds(allIds)

  // Collapse prunes the entire subtree so re-opening reveals only the next
  // generation again (not everything that was once expanded).
  const toggleAnc = useCallback((couple: PedigreeCouple): void => {
    setCamera((c) => ({ kind: 'focus', id: couple.id, tick: c.tick + 1 }))
    setAncExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(couple.id)) {
        const collect = (c: PedigreeCouple): void => {
          next.delete(c.id)
          if (c.fatherParents) collect(c.fatherParents)
          if (c.motherParents) collect(c.motherParents)
        }
        collect(couple)
      } else {
        next.add(couple.id)
      }
      return next
    })
  }, [])

  const toggleDesc = useCallback((couple: PedigreeCouple): void => {
    setCamera((c) => ({ kind: 'focus', id: couple.id, tick: c.tick + 1 }))
    setDescExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(couple.id)) {
        const collect = (c: PedigreeCouple): void => {
          next.delete(c.id)
          c.descendants.forEach(collect)
        }
        collect(couple)
      } else {
        next.add(couple.id)
      }
      return next
    })
  }, [])

  // ---- Bulk expand/collapse controls (reframe everything) ----
  const collapseAll = (): void => {
    fitCamera()
    setAncExpanded(new Set())
    setDescExpanded(new Set())
  }
  const expandAll = (): void => {
    fitCamera()
    const anc = new Set<string>()
    const ca = (c: PedigreeCouple): void => {
      anc.add(c.id)
      if (c.fatherParents) ca(c.fatherParents)
      if (c.motherParents) ca(c.motherParents)
    }
    ca(root)
    const desc = new Set<string>()
    const cd = (c: PedigreeCouple): void => {
      desc.add(c.id)
      c.descendants.forEach(cd)
    }
    if (root.descendants.length) {
      desc.add(root.id)
      root.descendants.forEach(cd)
    }
    setAncExpanded(anc)
    setDescExpanded(desc)
  }
  // The proband's OWN parents couple. The root couple is the proband + spouse,
  // so the proband's ancestry hangs off fatherParents (proband = husband) or
  // motherParents (proband = wife) — NOT the spouse's side.
  const probandParents =
    probandId && root.partner?.id === probandId ? root.motherParents : root.fatherParents

  // Expand a single direct line of the PROBAND: their father's (paternal) or
  // mother's (maternal) ancestry.
  const expandLine = (side: 'father' | 'mother'): void => {
    fitCamera()
    const s = new Set<string>([root.id])
    if (probandParents) {
      s.add(probandParents.id)
      let cur: PedigreeCouple | null =
        side === 'father' ? probandParents.fatherParents : probandParents.motherParents
      while (cur) {
        s.add(cur.id)
        cur = side === 'father' ? cur.fatherParents : cur.motherParents
      }
    }
    setAncExpanded(s)
    setDescExpanded(new Set())
  }

  const env = useMemo<CardEnv>(
    () => ({
      accent: layout.accent,
      issueIds,
      highlightIds,
      living: t('tree.living'),
      deceased: t('tree.deceased'),
      onSelectPerson,
      onRecenter,
      onAddParent,
      onAddChild,
      onAddSpouse,
      onSwitchUnion,
      onToggleAnc: toggleAnc,
      onToggleDesc: toggleDesc,
      fresh
    }),
    [
      layout.accent,
      issueIds,
      highlightIds,
      t,
      onSelectPerson,
      onRecenter,
      onAddParent,
      onAddChild,
      onAddSpouse,
      onSwitchUnion,
      toggleAnc,
      toggleDesc,
      fresh
    ]
  )
  const focusBox = camera.kind === 'focus' ? boxes.find((b) => b.couple.id === camera.id) : undefined

  return (
    <ChartFrame layout={layout} cardColor={cardColor} kinshipNotes={kinshipNotes}>
      <PanZoom
        fitKey={camera.kind === 'fit' ? camera.tick : undefined}
        contentWidth={width}
        contentHeight={height}
        inset={CANVAS_INSET}
        focusKey={camera.kind === 'focus' ? camera.tick : undefined}
        focusX={focusBox ? focusBox.x + COUPLE_W / 2 : undefined}
        focusY={focusBox ? focusBox.y : undefined}
      >
        <PedigreeCanvas
          boxes={boxes}
          links={links}
          width={width}
          height={height}
          rootId={root.id}
          ancExpanded={ancExpanded}
          descExpanded={descExpanded}
          env={env}
          stroke={layout.accent}
          strokeOpacity={layout.connectorOpacity}
          strokeWidth={layout.connectorWidth}
          filter={canvasFilter(layout)}
        />
      </PanZoom>
      <CanvasFoot end={footEnd}>
        <BranchTools onExpandAll={expandAll} onCollapseAll={collapseAll} onExpandLine={expandLine} />
      </CanvasFoot>
    </ChartFrame>
  )
}

/**
 * The drawn chart — only what lies in the render window: cards outside it are
 * not mounted at all, and every connector in view is drawn as ONE path (two
 * while freshly revealed ones fade in), instead of an element per card/line.
 */
const PedigreeCanvas = memo(function PedigreeCanvas({
  boxes,
  links,
  width,
  height,
  rootId,
  ancExpanded,
  descExpanded,
  env,
  stroke,
  strokeOpacity,
  strokeWidth,
  filter
}: {
  boxes: CoupleBox[]
  links: CoupleLink[]
  width: number
  height: number
  rootId: string
  ancExpanded: Set<string>
  descExpanded: Set<string>
  env: CardEnv
  stroke: string
  strokeOpacity: number
  strokeWidth: number
  filter?: string
}): JSX.Element {
  const win = useTreeWindow()
  const lod = useTreeLod()
  const fresh = env.fresh.current
  const visible = useMemo(
    () => (win ? boxes.filter((b) => inWindow(win, b.x, b.y - COUPLE_H / 2, b.x + COUPLE_W, b.y + COUPLE_H / 2)) : []),
    [boxes, win]
  )
  const paths = useMemo(() => {
    const old: string[] = []
    const now: string[] = []
    if (win)
      for (const l of links)
        if (inWindow(win, l.x0 - LINK_PAD, l.y0 - LINK_PAD, l.x1 + LINK_PAD, l.y1 + LINK_PAD))
          (fresh.ids.has(l.id) ? now : old).push(l.d)
    return { old: old.join(' '), now: now.join(' ') }
  }, [links, win, fresh])
  return (
    <div className="relative" style={{ width, height, filter }}>
      <svg className="absolute inset-0 overflow-visible" width={width} height={height}>
        {paths.old && (
          <path d={paths.old} fill="none" stroke={stroke} strokeOpacity={strokeOpacity} strokeWidth={strokeWidth} />
        )}
        {paths.now && (
          <path
            key={fresh.at}
            className="tm-tree-fade"
            d={paths.now}
            fill="none"
            stroke={stroke}
            strokeOpacity={strokeOpacity}
            strokeWidth={strokeWidth}
          />
        )}
      </svg>
      {visible.map((b) => (
        <CoupleCard
          key={b.uid}
          box={b}
          lod={lod}
          isRoot={b.couple.id === rootId}
          ancExpandedFlag={ancExpanded.has(b.couple.id)}
          descExpandedFlag={descExpanded.has(b.couple.id)}
          env={env}
        />
      ))}
    </div>
  )
})

// Cards compare by value: the layout recreates its box objects on every change,
// but a card whose couple, place and flags are unchanged has nothing to redo.
const sameCard = (a: CoupleCardProps, b: CoupleCardProps): boolean =>
  a.box.couple === b.box.couple &&
  a.box.x === b.box.x &&
  a.box.y === b.box.y &&
  a.box.kind === b.box.kind &&
  a.box.uid === b.box.uid &&
  a.lod === b.lod &&
  a.isRoot === b.isRoot &&
  a.ancExpandedFlag === b.ancExpandedFlag &&
  a.descExpandedFlag === b.descExpandedFlag &&
  a.env === b.env

interface CoupleCardProps {
  box: CoupleBox
  lod: TreeLod
  isRoot: boolean
  ancExpandedFlag: boolean
  descExpandedFlag: boolean
  env: CardEnv
}

const CoupleCard = memo(function CoupleCard({
  box,
  lod,
  isRoot,
  ancExpandedFlag,
  descExpandedFlag,
  env
}: CoupleCardProps): JSX.Element {
  const { t } = useTranslation()
  const fmtDate = useDateFormat()
  const { couple, x, y, kind } = box
  // Animate in only when this card was just revealed (not when panned into view).
  const [pop] = useState(() => isFresh(env.fresh.current, box.uid))
  const [showKids, setShowKids] = useState(false)
  const [addMenu, setAddMenu] = useState<'primary' | 'partner' | null>(null)
  const [unionMenu, setUnionMenu] = useState<'primary' | 'partner' | null>(null)
  const cardStyle = useCardStyle()
  const togglePrimaryUnions = useCallback(() => setUnionMenu((v) => (v === 'primary' ? null : 'primary')), [])
  const togglePartnerUnions = useCallback(() => setUnionMenu((v) => (v === 'partner' ? null : 'partner')), [])
  const familyId = couple.familyId
  const { onAddSpouse } = env
  const addHusband = useMemo(
    () => (familyId ? () => onAddSpouse(familyId, 'husband') : undefined),
    [familyId, onAddSpouse]
  )
  const addWife = useMemo(() => (familyId ? () => onAddSpouse(familyId, 'wife') : undefined), [familyId, onAddSpouse])

  const unionPerson = unionMenu === 'primary' ? couple.primary : couple.partner

  const isDesc = kind === 'desc'
  const hasParents = !!(couple.fatherParents || couple.motherParents)
  const hasDescendants = couple.descendants.length > 0
  const kids = couple.children ?? []
  const openUp = kids.length > 3

  // Inline "Add Parent" placeholders appear at genuine ancestor branch ends:
  // a person shown here who has no parents recorded in the DB. Never on
  // descendant cards (their parent is the card to the right).
  const canAddForPrimary = !isDesc && !!couple.primary && couple.fatherParents === null
  const canAddForPartner = !isDesc && !!couple.partner && couple.motherParents === null

  // Position is STATIC (set on every render), so a card and its connector lines
  // always move together — the camera (PanZoom) animates reframes.
  const place: CSSProperties = {
    width: COUPLE_W,
    left: x,
    top: y - COUPLE_H / 2,
    zIndex: showKids || addMenu || unionMenu ? 50 : undefined
  }

  // Zoomed far out: the card as plain shapes — same frame and footprint, no
  // text, icons or controls (they would be a few pixels tall anyway).
  if (lod === 'mini') {
    return (
      <div className={cn('absolute', pop && 'tm-tree-pop')} style={place}>
        <div
          className={cn('overflow-hidden', cardStyle.bg === 'auto' && 'bg-card')}
          style={cardStyleCss({ ...cardStyle, shadow: false }, env.accent, isRoot)}
        >
          <MiniRow person={couple.primary} highlightIds={env.highlightIds} />
          <div className="h-[18px] border-y border-border/60 bg-secondary/40" />
          <MiniRow person={couple.partner} highlightIds={env.highlightIds} />
          {(kids.length > 0 || familyId) && <div className="h-[25px] border-t border-border/60" />}
        </div>
      </div>
    )
  }

  return (
    <div className={cn('absolute', pop && 'tm-tree-pop')} style={place}>
      <div
        className={cn('overflow-hidden', cardStyle.bg === 'auto' && 'bg-card')}
        style={cardStyleCss(cardStyle, env.accent, isRoot)}
      >
        <PersonRow
          person={couple.primary}
          hasUnions={couple.primaryUnions.length > 1}
          onToggleUnions={togglePrimaryUnions}
          onSelect={env.onSelectPerson}
          onRecenter={env.onRecenter}
          living={env.living}
          deceased={env.deceased}
          highlightIds={env.highlightIds}
          hasIssue={!!couple.primary && env.issueIds.has(couple.primary.id)}
          onAddEmpty={addHusband}
          addLabel={t('tree.addFather')}
        />
        <div className="flex items-center gap-1 border-y border-border/60 bg-secondary/40 px-2.5 py-0.5">
          {couple.marriageOrder ? (
            <span
              title={t('person.marriageOrdinal', { count: couple.marriageOrder, ordinal: true })}
              className="shrink-0 rounded bg-primary/15 px-1 text-[9px] font-bold leading-[14px] text-primary"
            >
              {couple.marriageOrder}.
            </span>
          ) : null}
          <span className="truncate text-[10px] text-muted-foreground">
            {couple.marriageDate || couple.marriagePlace
              ? `⚭ ${[fmtDate(couple.marriageDate), couple.marriagePlace].filter(Boolean).join(' · ')}`
              : '⚭'}
          </span>
        </div>
        <PersonRow
          person={couple.partner}
          hasUnions={couple.partnerUnions.length > 1}
          onToggleUnions={togglePartnerUnions}
          onSelect={env.onSelectPerson}
          onRecenter={env.onRecenter}
          living={env.living}
          deceased={env.deceased}
          highlightIds={env.highlightIds}
          hasIssue={!!couple.partner && env.issueIds.has(couple.partner.id)}
          onAddEmpty={addWife}
          addLabel={t('tree.addMother')}
        />

        {/* Children summary + inline add-child (real unions only). */}
        {(kids.length > 0 || familyId) && (
          <div className="flex items-center justify-between border-t border-border/60 px-2.5 py-1 text-[11px] font-medium">
            {kids.length > 0 ? (
              <button onClick={() => setShowKids((v) => !v)} className="flex items-center gap-1 text-muted-foreground hover:text-foreground">
                {t('person.children')} ({kids.length})
                {showKids ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>
            ) : (
              <span className="text-muted-foreground/60">
                {t('person.children')} (0)
              </span>
            )}
            {familyId && (
              <button
                onClick={() => env.onAddChild(familyId)}
                className="flex items-center gap-0.5 text-primary hover:underline"
              >
                <Plus className="h-3 w-3" /> {t('person.addChild')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Floating children list — closes when you click anywhere else. */}
      {showKids && kids.length > 0 && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setShowKids(false)} />
          <div
            onWheel={(e) => e.stopPropagation()}
            className={`glass-strong absolute left-0 right-0 z-50 max-h-52 overflow-y-auto overscroll-contain rounded-2xl text-card-foreground ${
              openUp ? 'bottom-full mb-1' : 'top-full mt-1'
            }`}
          >
          {kids.map((k) => {
            const kn = formatName(k.given, k.surname) || k.name
            return (
            <button
              key={k.id}
              onClick={() => env.onSelectPerson(k.id)}
              className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-accent"
            >
              <PersonAvatar personId={k.id} name={kn} sex={k.sex} className="h-6 w-6 text-[9px]" />
              <span className="flex-1 truncate text-xs">{kn}</span>
              {k.birthYear && <span className="text-[10px] text-muted-foreground">{k.birthYear}</span>}
            </button>
            )
          })}
          </div>
        </>
      )}

      {/* Spouse switcher — re-roots on a different union (a different tree). */}
      {unionMenu && unionPerson && (
        <UnionMenu
          unions={unionMenu === 'primary' ? couple.primaryUnions : couple.partnerUnions}
          shown={couple.familyId}
          className={cn('left-full ml-2', unionMenu === 'primary' ? 'top-0' : 'bottom-0')}
          onPick={(id) => env.onSwitchUnion(unionPerson.id, id)}
          onClose={() => setUnionMenu(null)}
        />
      )}

      {/* Ancestor toggle — one toggle on the right (opens both lines). */}
      {hasParents && (
        <button
          onClick={() => env.onToggleAnc(couple)}
          title={ancExpandedFlag ? t('tree.collapse') : t('tree.expandAncestors')}
          className="absolute -right-3 top-1/2 z-10 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow hover:text-primary"
        >
          {ancExpandedFlag ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>
      )}

      {/* Descendant expand/collapse toggle (to the left) — root + descendant cards. */}
      {(isRoot || isDesc) && hasDescendants && (
        <button
          onClick={() => env.onToggleDesc(couple)}
          title={descExpandedFlag ? t('tree.collapse') : t('tree.expandDescendants')}
          className="absolute -left-3 top-1/2 z-10 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow hover:text-primary"
        >
          {descExpandedFlag ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      )}

      {/* Inline "Add Parent" placeholders at ancestor branch ends. */}
      {canAddForPrimary && (
        <AddParentNode
          className="-right-3 top-7"
          open={addMenu === 'primary'}
          onToggle={() => setAddMenu((v) => (v === 'primary' ? null : 'primary'))}
          onAdd={(sex) => env.onAddParent(couple.primary!.id, sex)}
          forName={couple.primary!.name}
        />
      )}
      {canAddForPartner && (
        <AddParentNode
          className="-right-3 bottom-7"
          open={addMenu === 'partner'}
          onToggle={() => setAddMenu((v) => (v === 'partner' ? null : 'partner'))}
          onAdd={(sex) => env.onAddParent(couple.partner!.id, sex)}
          forName={couple.partner!.name}
        />
      )}
    </div>
  )
}, sameCard)

/** The “+” at the end of a branch: asks whether a father or a mother is to be added. */
function AddParentNode({
  className,
  open,
  onToggle,
  onAdd,
  forName
}: {
  className: string
  open: boolean
  onToggle: () => void
  onAdd: (sex: Sex) => void
  forName: string
}): JSX.Element {
  const { t } = useTranslation()
  return (
    <div className={`absolute z-20 ${className}`}>
      <button
        onClick={onToggle}
        title={t('tree.addParentFor', { name: forName })}
        className="flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-primary/60 bg-background text-primary shadow-sm transition-colors hover:bg-primary hover:text-primary-foreground"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
      {open && <AddParentMenu name={forName} className="left-7 top-0" onAdd={onAdd} onClose={onToggle} />}
    </div>
  )
}

/** A person row of a `mini` card: avatar disc and name/date bars, no text. */
const MiniRow = memo(function MiniRow({
  person,
  highlightIds
}: {
  person: PedigreePerson | null
  highlightIds?: Set<string>
}): JSX.Element {
  const tint = useCardColor(person?.id)
  if (!person) return <div className="h-[42px]" />
  const matched = highlightIds?.has(person.id)
  const dimmed = !!highlightIds && !matched
  const len = (formatName(person.given, person.surname) || person.name).length
  return (
    <div
      className={cn('relative flex h-[42px] items-center gap-2 px-2.5', dimmed && 'opacity-25', matched && 'bg-primary/10')}
      style={tint && !matched ? { backgroundColor: `${tint}14` } : undefined}
    >
      {tint && <span className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: tint }} />}
      <span className={cn('h-8 w-8 shrink-0 rounded-full', SEX_TINT[person.sex] ?? 'bg-zinc-500/20')} />
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="h-[7px] rounded-full bg-foreground/40" style={{ width: `${Math.min(92, 28 + len * 3.2)}%` }} />
        <span className="h-[5px] w-2/5 rounded-full bg-foreground/20" />
      </span>
    </div>
  )
})

const PersonRow = memo(function PersonRow({
  person,
  onSelect,
  onRecenter,
  living,
  deceased,
  hasUnions,
  onToggleUnions,
  hasIssue,
  onAddEmpty,
  addLabel,
  highlightIds
}: {
  person: PedigreePerson | null
  onSelect: (id: string) => void
  onRecenter: (id: string) => void
  living: string
  deceased: string
  hasUnions?: boolean
  onToggleUnions?: () => void
  hasIssue?: boolean
  onAddEmpty?: () => void
  addLabel?: string
  highlightIds?: Set<string>
}): JSX.Element {
  // Drop portrait images when zoomed out — dozens of decoded photos are the main
  // cause of slowdown on a fully-expanded tree.
  const lod = useTreeLod()
  const tint = useCardColor(person?.id)
  const kinNote = useKinshipNote(person?.id)
  const fsChange = useAppStore((s) => (person ? s.fsChanges[person.id] : undefined))
  const { t } = useTranslation()
  // Opt-in bigger / bolder name labels (default 'normal' → no change).
  const labelStrength = usePedigreeSettings((s) => s.labelStrength)
  if (!person) {
    return (
      <div className="flex h-[42px] items-center gap-2 px-2.5 text-xs text-muted-foreground/50">
        <div className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-border">
          {onAddEmpty && <Plus className="h-3.5 w-3.5 text-muted-foreground/60" />}
        </div>
        {onAddEmpty ? (
          <button onClick={onAddEmpty} className="flex items-center gap-1 font-medium text-primary hover:underline">
            <Plus className="h-3 w-3" /> {addLabel}
          </button>
        ) : (
          '—'
        )}
      </div>
    )
  }
  const display = formatName(person.given, person.surname) || person.name
  // The filter lights up whom it found and dims everyone else.
  const matched = highlightIds?.has(person.id)
  const dimmed = !!highlightIds && !matched
  return (
    <div
      className={cn(
        'group/row relative flex h-[42px] items-center gap-2 px-2.5 transition-opacity',
        dimmed && 'opacity-25',
        matched && 'bg-primary/10'
      )}
      style={tint && !matched ? { backgroundColor: `${tint}14` } : undefined}
    >
      {tint && <span className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: tint }} />}
      <PersonAvatar
        personId={person.id}
        name={display}
        sex={person.sex}
        noPhoto={lod !== 'full'}
        className="h-8 w-8 text-[11px]"
      />
      <button
        onClick={() => onSelect(person.id)}
        className="min-w-0 flex-1 text-left"
      >
        <div className="flex items-center gap-1">
          {hasIssue && (
            <span title={t('nav.issues')} aria-label={t('nav.issues')} className="shrink-0">
              <AlertTriangle className="h-3 w-3 text-amber-500" />
            </span>
          )}
          {kinNote && (
            <span title={kinNote} aria-label={kinNote} className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-amber-500 text-white">
              <Link2 className="h-2.5 w-2.5" />
            </span>
          )}
          {fsChange && (
            <span
              role="button"
              title={t('fs.updateAvailable')}
              onClick={(e) => {
                e.stopPropagation()
                window.dispatchEvent(new CustomEvent('fs-open-sync', { detail: { personId: person.id } }))
              }}
              className="flex h-3.5 w-3.5 shrink-0 cursor-pointer items-center justify-center rounded-full bg-emerald-500 text-white shadow hover:bg-emerald-600"
            >
              <TreeDeciduous className="h-2.5 w-2.5" />
            </span>
          )}
          <span
            className="truncate text-[13px] font-semibold leading-tight hover:text-primary"
            style={labelStyle(labelStrength, 13)}
          >
            {display}
          </span>
          {person.docs > 0 && (
            <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-primary/15 px-1 text-[9px] font-medium text-primary">
              <FileText className="h-2 w-2" />
              {person.docs}
            </span>
          )}
        </div>
        <span className="block text-[11px] leading-tight text-muted-foreground">{lifespan(person, living, deceased)}</span>
      </button>
      {hasUnions && (
        <button
          onClick={onToggleUnions}
          title={t('tree.switchUnion')}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-amber-500 hover:bg-accent"
        >
          <Users className="h-3.5 w-3.5" />
        </button>
      )}
      {/* Reveal with `invisible`, NOT `hidden`: the button keeps its slot in the
          row at all times. Appearing out of nothing on hover used to widen the
          row's content by 24px, shoving the name and the spouse switcher aside —
          so the target moved the moment the pointer reached it, worst of all on
          rows that carry both buttons. `invisible` also blocks clicks while
          hidden, so nothing can be hit by accident. */}
      <button
        onClick={() => onRecenter(person.id)}
        title={t('tree.centerHere')}
        className="invisible flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-primary group-hover/row:visible"
      >
        <Crosshair className="h-3.5 w-3.5" />
      </button>
    </div>
  )
})
