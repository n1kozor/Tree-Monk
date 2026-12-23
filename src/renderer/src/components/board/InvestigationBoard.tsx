import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type EdgeTypes,
  type NodeTypes
} from '@xyflow/react'
import { Maximize, Minus, Plus, Wand2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { BoardNodeKind } from '@shared/types'
import { toastUndo } from '@/lib/toastUndo'
import { EmptyState } from '@/components/common/EmptyState'
import { CANVAS_INSET, CanvasFoot, GroupedTool, ToolGroup } from '@/components/layout/Canvas'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { VIEW_META } from '@/lib/viewMeta'
import { BoardBar } from './BoardBar'
import { BoardMenu, type MenuTarget } from './BoardMenu'
import { BoardWizard } from './BoardWizard'
import { FuseEdge, ThreadEdge } from './edges'
import { KINDS } from './kinds'
import { DocumentNode } from './nodes/DocumentNode'
import { EvidenceNode } from './nodes/EvidenceNode'
import { LinkNode } from './nodes/LinkNode'
import { MapNode } from './nodes/MapNode'
import { MysteryNode } from './nodes/MysteryNode'
import { NoteNode } from './nodes/NoteNode'
import { PersonNode } from './nodes/PersonNode'
import { ZoneNode } from './nodes/ZoneNode'
import { freePlace, useBoardStore } from './useBoardStore'

const nodeTypes: NodeTypes = {
  note: NoteNode,
  person: PersonNode,
  document: DocumentNode,
  evidence: EvidenceNode,
  mystery: MysteryNode,
  zone: ZoneNode,
  link: LinkNode,
  map: MapNode
}
const edgeTypes: EdgeTypes = { thread: ThreadEdge, fuse: FuseEdge }

const isTyping = (el: Element | null): boolean => !!el?.closest('input, textarea')

/** A wall to pin people, notes and finds to, and to tie them together with threads. */
function BoardCanvas(): JSX.Element {
  const { t } = useTranslation()
  const wrapper = useRef<HTMLDivElement>(null)
  const { screenToFlowPosition, fitView, zoomIn, zoomOut } = useReactFlow()
  const {
    nodes,
    edges,
    loaded,
    loadBoards,
    boardMode,
    connecting,
    setConnecting,
    spotlightId,
    setSpotlight,
    onNodesChange,
    onEdgesChange,
    onConnect,
    addDroppedFiles,
    addPastedImage
  } = useBoardStore()
  const [menu, setMenu] = useState<MenuTarget | null>(null)
  const [wizardOpen, setWizardOpen] = useState(false)
  const cork = boardMode === 'corkboard'

  useEffect(() => void loadBoards(), [loadBoards])

  const fit = useCallback(
    (ids?: string[]): void =>
      void fitView({
        nodes: ids?.map((id) => ({ id })),
        padding: { x: '32px', top: `${CANVAS_INSET.top}px`, bottom: `${CANVAS_INSET.bottom}px` },
        maxZoom: 1,
        duration: 400
      }),
    [fitView]
  )

  /** The card in the spotlight and what is tied to it. All the rest is dimmed. */
  const lit = useMemo(() => {
    if (!spotlightId) return null
    const ends = edges.filter((e) => e.source === spotlightId || e.target === spotlightId)
    return new Set([spotlightId, ...ends.flatMap((e) => [e.source, e.target])])
  }, [spotlightId, edges])

  // A board opens with everything in view — or with the person one came to it for.
  const opened = useRef(false)
  useEffect(() => {
    if (loaded && !opened.current) fit(lit ? [...lit] : undefined)
    opened.current = loaded
  }, [loaded, lit, fit])

  const shownNodes = useMemo(
    () =>
      nodes.map((n) =>
        !lit || n.data.kind === 'zone'
          ? n
          : { ...n, style: { ...n.style, opacity: lit.has(n.id) ? 1 : 0.16, transition: 'opacity .2s' } }
      ),
    [nodes, lit]
  )
  const shownEdges = useMemo(
    () =>
      edges.map((e) => ({
        ...e,
        type: cork ? 'thread' : 'fuse',
        data: { ...e.data, dimmed: !!lit && !(lit.has(e.source) && lit.has(e.target)) }
      })),
    [edges, cork, lit]
  )

  const middle = useCallback((): { x: number; y: number } => {
    const { left, top, width, height } = wrapper.current!.getBoundingClientRect()
    return screenToFlowPosition({ x: left + width / 2, y: top + height / 2 })
  }, [screenToFlowPosition])

  /** Where something new goes: beside the other cards, below the tools. */
  const spawnAt = useCallback((): { x: number; y: number } => {
    const { left, right, top, bottom } = wrapper.current!.getBoundingClientRect()
    const { x, y } = screenToFlowPosition({ x: left, y: top + CANVAS_INSET.top })
    const end = screenToFlowPosition({ x: right, y: bottom })
    return freePlace({ x, y, w: end.x - x, h: end.y - y })
  }, [screenToFlowPosition])

  // A picture from the clipboard lands in the middle.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent): void => {
      // The board stays there, hidden, while one is on another page.
      if (!wrapper.current?.offsetParent || isTyping(document.activeElement)) return
      const picture = [...(e.clipboardData?.items ?? [])].find((item) => item.type.startsWith('image/'))?.getAsFile()
      if (!picture) return
      e.preventDefault()
      const reader = new FileReader()
      reader.onload = () => void addPastedImage(String(reader.result), middle())
      reader.readAsDataURL(picture)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [addPastedImage, middle])

  const remove = useCallback(
    (ids: string[]): void => {
      if (!ids.length) return
      const board = useBoardStore.getState()
      const taken = board.remove(ids)
      toastUndo(t('board.removed'), () => board.putBack(taken))
    },
    [t]
  )

  const openMenu = (e: MouseEvent | React.MouseEvent, target: Omit<MenuTarget, 'x' | 'y'> = {}): void => {
    e.preventDefault()
    setMenu({ x: e.clientX, y: e.clientY, ...target })
  }

  return (
    <div
      ref={wrapper}
      className={cn('relative h-full w-full', cork && 'cork-surface', connecting && 'tm-connecting')}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const paths = [...e.dataTransfer.files].map((file) => window.api.app.pathForFile(file)).filter(Boolean)
        if (paths.length) void addDroppedFiles(paths, screenToFlowPosition({ x: e.clientX, y: e.clientY }))
      }}
      onKeyDown={(e) => {
        if ((e.key !== 'Delete' && e.key !== 'Backspace') || isTyping(e.target as Element)) return
        remove([...nodes, ...edges].filter((item) => item.selected).map((item) => item.id))
      }}
    >
      <svg className="pointer-events-none absolute h-0 w-0">
        <filter id="thread-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="3" stdDeviation="2.5" floodColor="#000" floodOpacity="0.45" />
        </filter>
      </svg>

      <ReactFlow
        nodes={shownNodes}
        edges={shownEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectStart={() => setConnecting(true)}
        onConnectEnd={() => setConnecting(false)}
        onNodeContextMenu={(e, node) => openMenu(e, { nodeId: node.id })}
        onEdgeContextMenu={(e, edge) => openMenu(e, { edgeId: edge.id })}
        onEdgeClick={(e, edge) => openMenu(e, { edgeId: edge.id })}
        onPaneContextMenu={(e) => openMenu(e)}
        onNodeClick={(_, node) => setSpotlight(node.type === 'zone' ? null : node.id)}
        onPaneClick={() => setSpotlight(null)}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={34}
        elevateNodesOnSelect={false}
        elevateEdgesOnSelect={false}
        // The order of the store: zones, threads, cards. Otherwise a thread comes to
        // lie over the cards of a zone.
        zIndexMode="manual"
        onlyRenderVisibleElements
        minZoom={0.1}
        maxZoom={2.5}
        proOptions={{ hideAttribution: true }}
        // See onKeyDown above. The key here would work on every page, as long as a card is selected.
        deleteKeyCode={null}
      >
        {!cork && <Background variant={BackgroundVariant.Dots} gap={22} size={1.5} color="hsl(var(--dots))" />}
        {nodes.length > 0 && (
          <MiniMap
            pannable
            zoomable
            position="bottom-left"
            nodeColor={(n) => KINDS[n.type as BoardNodeKind].color}
            nodeBorderRadius={12}
            maskColor="hsl(var(--foreground) / 0.12)"
            bgColor="transparent"
            style={{ width: 168, height: 116 }}
            className="glass-subtle !bottom-4 !left-6 !m-0 overflow-hidden rounded-xl"
          />
        )}
      </ReactFlow>

      <BoardBar spawnAt={spawnAt} onWizard={() => setWizardOpen(true)} onOrganized={fit} onRemove={remove} />
      <CanvasFoot
        end={
          <ToolGroup>
            <GroupedTool icon={<Maximize />} title={t('board.fit')} onClick={() => fit()} />
            <GroupedTool icon={<Minus />} title={t('documents.zoomOut')} onClick={() => void zoomOut({ duration: 200 })} />
            <GroupedTool icon={<Plus />} title={t('documents.zoomIn')} onClick={() => void zoomIn({ duration: 200 })} />
          </ToolGroup>
        }
      />

      {loaded && !nodes.length && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className="glass-strong pointer-events-auto flex w-96 rounded-3xl">
            <EmptyState icon={VIEW_META.board.icon} title={t('board.empty')} note={t('board.dropHint')}>
              <Button onClick={() => setWizardOpen(true)}>
                <Wand2 />
                {t('board.wizard.button')}
              </Button>
            </EmptyState>
          </div>
        </div>
      )}

      {menu && <BoardMenu key={`${menu.x},${menu.y}`} at={menu} onClose={() => setMenu(null)} onRemove={remove} />}
      <BoardWizard open={wizardOpen} onClose={() => setWizardOpen(false)} spawnAt={middle} onCreated={fit} />
    </div>
  )
}

export function InvestigationBoard(): JSX.Element {
  return (
    <ReactFlowProvider>
      <BoardCanvas />
    </ReactFlowProvider>
  )
}
