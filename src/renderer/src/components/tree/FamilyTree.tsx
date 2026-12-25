import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ChartPie,
  Download,
  ListFilter,
  LocateFixed,
  Minus,
  Network,
  Plus,
  Printer,
  SlidersHorizontal,
  TreeDeciduous,
  UserPlus,
  Waypoints
} from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'
import { PersonField } from '@/components/common/PersonField'
import { AddRelativeDialog } from '@/components/person/AddRelativeDialog'
import { FamilySearchDialog } from '@/components/settings/FamilySearchDialog'
import { CanvasBar, CanvasFoot, GroupedTool, ToolButton, ToolGroup } from '@/components/layout/Canvas'
import { Button } from '@/components/ui/button'
import { FadeOut } from '@/components/ui/dialog'
import { Segmented } from '@/components/ui/segmented'
import { useFsAccount } from '@/hooks/useFsAccount'
import { useFsMode } from '@/hooks/useFsMode'
import { useTreeMarks } from '@/hooks/useTreeMarks'
import { buildColoring, type ColorBy } from '@/lib/customColor'
import { parentPlace, type OpenPlace } from '@/lib/familyEdits'
import { ensureFsSession } from '@/lib/fsSession'
import { matchTreeFilter, NO_TREE_FILTER, type TreeFilter } from '@/lib/treeFilter'
import { useAppStore } from '@/store/useAppStore'
import { usePedigreeSettings, type TreeViewKind } from '@/store/usePedigreeSettings'
import type { PedigreeCouple, Sex, TreeNodeDatum } from '@shared/types'
import { DescendantTree } from './DescendantTree'
import { ExportTreeDialog } from './ExportTreeDialog'
import { FanChart } from './FanChart'
import { FirstPersonWizard } from './FirstPersonWizard'
import { PedigreeChart } from './PedigreeChart'
import { PortraitChart } from './PortraitChart'
import { TreeFilterPanel } from './TreeFilterPanel'
import { TreeLookPanel } from './TreeLookPanel'
import { WholeTree } from './WholeTree'

/** What a view draws; the whole tree works on the lists of people and families. */
type Drawn =
  | { kind: 'couples'; root: PedigreeCouple | null }
  | { kind: 'ancestors' | 'descendants'; root: TreeNodeDatum | undefined }

const VIEWS: readonly { value: TreeViewKind; label: string; icon: JSX.Element; draws: Drawn['kind'] | null }[] = [
  { value: 'landscape', label: 'tree.viewLandscape', icon: <Network className="-rotate-90" />, draws: 'couples' },
  { value: 'portrait', label: 'tree.viewPortrait', icon: <Network className="rotate-180" />, draws: 'couples' },
  { value: 'fan', label: 'tree.viewFan', icon: <ChartPie />, draws: 'ancestors' },
  { value: 'descendants', label: 'tree.viewDescendants', icon: <Network />, draws: 'descendants' },
  { value: 'whole', label: 'tree.viewWhole', icon: <Waypoints />, draws: null }
]
const [FEWEST, MOST] = [2, 13]

/** The tree — or, while there is nobody in it, the way to its first person. */
export function FamilyTree(): JSX.Element {
  const empty = useAppStore((s) => s.people.length === 0)
  const [starting, setStarting] = useState(false)
  const [importing, setImporting] = useState(false)
  return (
    <>
      {empty ? <EmptyTree onStart={() => setStarting(true)} onImport={() => setImporting(true)} /> : <Drawing />}
      <FamilySearchDialog open={importing} onOpenChange={setImporting} />
      {/* Outside of both: it still has something to say when the person is there. */}
      <FirstPersonWizard open={starting} onOpenChange={setStarting} />
    </>
  )
}

function EmptyTree({ onStart, onImport }: { onStart: () => void; onImport: () => void }): JSX.Element | null {
  const { t } = useTranslation()
  const { configured } = useFsAccount()
  const loading = useAppStore((s) => s.loading)
  const setView = useAppStore((s) => s.setView)
  if (loading) return null
  return (
    <div className="flex h-full w-full">
      <EmptyState icon={TreeDeciduous} title={t('firstPerson.emptyTitle')} note={t('firstPerson.emptyDesc')}>
        <Button onClick={onStart} data-testid="first-person-cta">
          <UserPlus />
          {t('firstPerson.cta')}
        </Button>
        {configured && (
          <Button variant="outline" onClick={onImport} data-testid="tree-from-fs">
            <Download />
            {t('firstPerson.fromFs')}
          </Button>
        )}
        <p className="basis-full pt-1 text-xs text-muted-foreground">
          {t('firstPerson.importAlt')}{' '}
          <button
            type="button"
            className="font-medium text-primary underline-offset-2 hover:underline"
            onClick={() => setView('settings')}
          >
            {t('firstPerson.importLink')}
          </button>
        </p>
      </EmptyState>
    </div>
  )
}

function Drawing(): JSX.Element {
  const { t } = useTranslation()
  const look = usePedigreeSettings()
  const { viewKind: view, fanGenerations: generations } = look
  const people = useAppStore((s) => s.people)
  const families = useAppStore((s) => s.families)
  const selectPerson = useAppStore((s) => s.selectPerson)
  const treeRootId = useAppStore((s) => s.treeRootId)
  const treeFocusNonce = useAppStore((s) => s.treeFocusNonce)
  const defaultRootId = useAppStore((s) => s.defaultRootId)
  const setDefaultRoot = useAppStore((s) => s.setDefaultRoot)
  // The cards show how many sources a person has: a document added or removed
  // changes the first of these, a citation the second.
  const docTotal = useAppStore((s) => s.documents.length)
  const sourcesNonce = useAppStore((s) => s.sourcesNonce)
  const fsMode = useFsMode()
  const startFsScan = useAppStore((s) => s.startFsScan)
  const fsScanRunning = useAppStore((s) => s.fsScan?.running ?? false)
  const { issueIds, kinshipNotes } = useTreeMarks()

  const [rootId, setRootId] = useState<string | undefined>(undefined)
  /** The marriage to draw, where the person had more than one. */
  const [rootFamilyId, setRootFamilyId] = useState<string | undefined>(undefined)
  const [drawn, setDrawn] = useState<Drawn | null>(null)
  const [openPlace, setOpenPlace] = useState<OpenPlace | null>(null)
  const [printOpen, setPrintOpen] = useState(false)
  const [lookOpen, setLookOpen] = useState(false)
  const [found, setFound] = useState<{ id: string; nonce: number } | null>(null)

  // The page stays mounted while others are shown, and its camera can drift
  // meanwhile. Another number here brings the whole drawing back into view,
  // without touching which branches are open.
  const [refit, setRefit] = useState(0)
  const visible = useAppStore((s) => s.activeTabId === null && s.view === 'tree')
  const wasVisible = useRef(visible)
  useEffect(() => {
    if (visible && !wasVisible.current) setRefit((n) => n + 1)
    wasVisible.current = visible
  }, [visible])

  const recenter = useCallback((id: string) => {
    setRootId(id)
    setRootFamilyId(undefined)
  }, [])

  // Another start person, or “this person's tree” on a profile. The nonce brings
  // the tree back to somebody it has been moved away from in the meantime.
  useEffect(() => {
    if (treeRootId) recenter(treeRootId)
  }, [treeRootId, treeFocusNonce, recenter])

  const { draws } = VIEWS.find((v) => v.value === view)!
  useEffect(() => {
    if (!draws) return
    let current = true
    const { tree } = window.api
    const load: Promise<Drawn> =
      draws === 'couples'
        ? tree.pedigree(rootId, rootFamilyId).then((root) => ({ kind: draws, root }))
        : tree.build(rootId, draws).then(([root]) => ({ kind: draws, root }))
    void load.then((next) => current && setDrawn(next))
    return () => {
      current = false
    }
  }, [people, families, draws, rootId, rootFamilyId, docTotal, sourcesNonce])

  const switchUnion = useCallback((personId: string, familyId: string) => {
    setRootId(personId)
    setRootFamilyId(familyId)
  }, [])
  const addParent = useCallback(
    (childId: string, sex: Sex) => {
      const { families } = useAppStore.getState()
      const side = sex === 'F' ? 'wifeId' : 'husbandId'
      setOpenPlace(parentPlace(childId, side, families.find((f) => f.childIds.includes(childId))?.id))
    },
    []
  )
  const addChild = useCallback((familyId: string) => setOpenPlace({ kind: 'child', familyId, beside: {} }), [])
  const addSpouse = useCallback(
    (familyId: string, role: 'husband' | 'wife') =>
      setOpenPlace({ kind: 'partner', side: role === 'wife' ? 'wifeId' : 'husbandId', familyId, beside: {} }),
    []
  )

  // The filter lights people up on the cards and stays on when its panel is closed.
  const [filterOpen, setFilterOpen] = useState(false)
  const [filter, setFilter] = useState<TreeFilter>(NO_TREE_FILTER)
  const [colorBy, setColorBy] = useState<ColorBy>('none')
  const filterable = draws === 'couples'
  const highlightIds = useMemo(() => matchTreeFilter(people, filter), [people, filter])
  const { colorById, legend } = useMemo(() => buildColoring(people, colorBy, t), [people, colorBy, t])
  const cardColor = useMemo(
    () => (colorBy === 'none' ? undefined : (id: string) => colorById.get(id)),
    [colorBy, colorById]
  )

  const reset = defaultRootId && (
    <ToolButton
      icon={<LocateFixed />}
      title={t('tree.resetToRoot')}
      onClick={() => {
        recenter(defaultRootId)
        setRefit((n) => n + 1)
      }}
    >
      <span className="hidden xl:inline">{t('tree.resetToRoot')}</span>
    </ToolButton>
  )
  const cards = {
    probandId: rootId,
    kinshipNotes,
    onSelectPerson: selectPerson,
    onRecenter: recenter,
    onAddParent: addParent,
    onAddSpouse: addSpouse,
    highlightIds,
    cardColor,
    refitSignal: refit,
    layout: look,
    footEnd: reset
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      {drawn?.kind === 'couples' && drawn.root && view === 'landscape' && (
        <PedigreeChart
          root={drawn.root}
          issueIds={issueIds}
          onAddChild={addChild}
          onSwitchUnion={switchUnion}
          {...cards}
        />
      )}
      {drawn?.kind === 'couples' && drawn.root && view === 'portrait' && (
        <PortraitChart root={drawn.root} {...cards} />
      )}
      {drawn?.kind === 'ancestors' && drawn.root && view === 'fan' && (
        <FanChart
          data={drawn.root}
          generations={generations}
          sweep={look.fanSweep}
          colorMode={look.fanColorMode}
          showYears={look.fanShowYears}
          accent={look.accent}
          font={look.fanFont}
          refit={refit}
          onSelect={selectPerson}
        />
      )}
      {drawn?.kind === 'descendants' && drawn.root && view === 'descendants' && (
        <DescendantTree data={drawn.root} refit={refit} onSelect={selectPerson} />
      )}
      {(view === 'fan' || view === 'descendants') && <CanvasFoot end={reset} />}
      {view === 'whole' && (
        <WholeTree
          found={found}
          startId={rootId}
          lookOpen={lookOpen}
          onLookClose={() => setLookOpen(false)}
          printOpen={printOpen}
          onPrintOpenChange={setPrintOpen}
        />
      )}

      <CanvasBar
        end={
          <>
            {fsMode && (
              <ToolButton
                icon={<TreeDeciduous className="text-emerald-600 dark:text-emerald-400" />}
                title={t('fsScan.title')}
                disabled={fsScanRunning}
                onClick={() => void ensureFsSession().then((ok) => ok && void startFsScan())}
              >
                {t('fsScan.button')}
              </ToolButton>
            )}
            <ToolButton
              icon={<Printer />}
              title={t('export.title')}
              onClick={() => setPrintOpen(true)}
              data-testid="tree-export"
            >
              {t('export.treeAction')}
            </ToolButton>
            <ToolButton
              icon={<SlidersHorizontal />}
              title={t('tree.displaySettings')}
              pressed={lookOpen}
              onClick={() => setLookOpen((open) => !open)}
              data-testid="tree-look"
            >
              {t('tree.displaySettings')}
            </ToolButton>
          </>
        }
      >
        <Segmented
          floating
          aria-label={t('nav.tree')}
          value={view}
          onChange={(viewKind) => look.set({ viewKind })}
          options={VIEWS.map(({ value, label, icon }) => ({
            value,
            label: t(label),
            icon,
            testId: `tree-view-${value}`
          }))}
        />
        {view === 'whole' ? (
          <PersonField
            floating
            label={t('whole.find')}
            value={found?.id}
            onChange={(id) => setFound({ id, nonce: Date.now() })}
            data-testid="whole-search"
          />
        ) : (
          <PersonField
            floating
            label={t('tree.chooseRoot')}
            value={rootId}
            onChange={(id) => {
              recenter(id)
              void setDefaultRoot(id)
            }}
            data-testid="tree-root"
          />
        )}
        {filterable && (
          <ToolButton
            icon={<ListFilter />}
            title={t('tree.filter')}
            pressed={filterOpen || !!highlightIds || colorBy !== 'none'}
            onClick={() => setFilterOpen((open) => !open)}
            data-testid="tree-filter-button"
          >
            {t('tree.filter')}
          </ToolButton>
        )}
        {view === 'fan' && (
          <ToolGroup>
            <GroupedTool
              icon={<Minus />}
              title={t('tree.fewerGenerations')}
              disabled={generations <= FEWEST}
              onClick={() => look.set({ fanGenerations: generations - 1 })}
            />
            <span className="whitespace-nowrap px-1 text-[13px] tabular-nums">
              {generations} {t('tree.generations')}
            </span>
            <GroupedTool
              icon={<Plus />}
              title={t('tree.moreGenerations')}
              disabled={generations >= MOST}
              onClick={() => look.set({ fanGenerations: generations + 1 })}
            />
          </ToolGroup>
        )}
      </CanvasBar>

      {filterable && filterOpen && (
        <TreeFilterPanel
          filter={filter}
          onFilter={setFilter}
          onClear={() => setFilter(NO_TREE_FILTER)}
          found={highlightIds?.size}
          colorBy={colorBy}
          onColorBy={setColorBy}
          legend={legend}
          onClose={() => setFilterOpen(false)}
        />
      )}
      {view !== 'whole' && lookOpen && <TreeLookPanel view={view} onClose={() => setLookOpen(false)} />}

      <FadeOut>
        {openPlace && (
          <AddRelativeDialog place={openPlace} onAdded={selectPerson} onClose={() => setOpenPlace(null)} />
        )}
      </FadeOut>
      {view !== 'whole' && (
        <ExportTreeDialog
          open={printOpen}
          onOpenChange={setPrintOpen}
          fan={view === 'fan'}
          rootId={rootId}
          rootFamilyId={rootFamilyId}
          fanGenerations={generations}
        />
      )}
    </div>
  )
}
