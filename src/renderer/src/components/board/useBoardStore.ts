import { useTranslation } from 'react-i18next'
import { create } from 'zustand'
import dagre from '@dagrejs/dagre'
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange
} from '@xyflow/react'
import type { BoardEdge, BoardMeta, BoardNode, BoardNodeKind, EdgeCertainty } from '@shared/types'
import type { InvestigationPlan } from '@/lib/boardWizard'
import { useAppStore } from '@/store/useAppStore'
import { useSettings } from '@/store/useSettings'

const BOARD_KEY = 'treemonk.currentBoard'
let activeBoardId = localStorage.getItem(BOARD_KEY) || 'main'
let boardLoadVersion = 0

export interface BoardNodeData extends Record<string, unknown> {
  kind: BoardNodeKind
  refId: string | null
  label: string | null
  content: string | null
  color?: string
  /** Explicit width when the user has resized the node (or zone width). */
  width?: number
  /** Explicit height (zones, resized evidence). */
  height?: number
  /** For document/evidence nodes: MIME + extension. */
  mime?: string
  ext?: string
  /** Id of the Investigation Zone this node belongs to (membership persists). */
  parentZoneId?: string | null
  researchAction?: boolean
  actionDone?: boolean
  investigationClueId?: string
  investigationCategory?: string
  investigationColumns?: string[]
}

export type BoardMode = 'flat' | 'corkboard'

type Point = { x: number; y: number }

/** Cards and threads that were taken off a board. */
interface Taken {
  boardId: string
  nodes: Node<BoardNodeData>[]
  edges: Edge[]
}

const MODE_KEY = 'treemonk.boardMode'

interface BoardStore {
  nodes: Node<BoardNodeData>[]
  edges: Edge[]
  boardMode: BoardMode
  loaded: boolean

  boards: BoardMeta[]
  currentBoardId: string
  connecting: boolean
  editingNodeId: string | null
  /** Spotlight focus — when set, unconnected nodes/edges dim. */
  spotlightId: string | null
  /** One-shot: node to spotlight when the NEXT load() completes — set by the
   *  profile's "on the board" jump, consumed exactly once by load(). */
  pendingSpotlightId: string | null

  setBoardMode: (m: BoardMode) => void
  setConnecting: (v: boolean) => void
  requestEdit: (id: string | null) => void
  setSpotlight: (id: string | null) => void
  /** Profile → board jump: aim the store at (boardId, nodeId) without loading.
   *  The next load() — the board's own mount-load, or one the caller starts —
   *  lands on that board and spotlights the node. */
  prepareFocus: (boardId: string, nodeId: string) => void

  load: () => Promise<void>
  loadBoards: () => Promise<void>
  switchBoard: (id: string) => Promise<void>
  createBoard: (name: string) => Promise<void>
  renameBoard: (id: string, name: string) => Promise<void>
  removeBoard: (id: string) => Promise<void>
  duplicateBoard: (id: string, name: string) => Promise<void>
  /** Lays the cards out by their threads; done when they have all arrived. */
  organize: () => Promise<void>

  onNodesChange: (changes: NodeChange[]) => void
  onEdgesChange: (changes: EdgeChange[]) => void
  onConnect: (conn: Connection) => void
  updateNodeData: (id: string, patch: Partial<BoardNodeData>) => void
  persistNode: (id: string) => void
  /** Both of these. */
  saveNodeData: (id: string, patch: Partial<BoardNodeData>) => void
  setResearchActionDone: (id: string, done: boolean) => Promise<void>

  changeEdge: (id: string, change: { label?: string; certainty?: EdgeCertainty; color?: string | null }) => void

  /** Puts something new on the board. Without `data` one goes on to write on it. */
  add: (kind: BoardNodeKind, position: Point, data?: Partial<BoardNodeData>) => void
  /** Asks for files and pins them. */
  addDocuments: (position: Point) => Promise<void>
  addDroppedFiles: (paths: string[], position: Point) => Promise<void>
  addPastedImage: (dataUrl: string, position: Point) => Promise<void>
  /** Takes cards and threads off; the threads of a card go with it. */
  remove: (ids: string[]) => Taken
  /** Undoes that. */
  putBack: (taken: Taken) => void
  /** Wizard: drop a whole investigation cluster (zone + mystery + clues + threads). */
  assembleInvestigation: (plan: InvestigationPlan, center: { x: number; y: number }) => Promise<string[]>
}

const newId = (prefix: string): string => `${prefix}_${crypto.randomUUID()}`

// Stacking: zones (paper) sit BELOW the string edges (zIndex 1), and all other
// nodes sit above the strings. So threads are always visible over a zone.
const Z_ZONE = 0
const Z_NODE = 2
const Z_EDGE = 1

/** The size of a new zone. */
const ZONE = { width: 360, height: 240 }

/** Room for a new card. How large it gets is only known once it is there. */
export const CARD = { width: 240, height: 160 }

/** Earlier versions wrote this on new cards, in English whatever the language. */
const OLD_LABELS = new Set(['New person', 'Unknown', 'Investigation Zone'])

function toRfNode(n: BoardNode): Node<BoardNodeData> {
  const data: BoardNodeData = {
    kind: n.kind,
    refId: n.refId,
    label: n.label && OLD_LABELS.has(n.label) ? null : n.label,
    content: n.content,
    color: (n.data?.color as string) ?? undefined,
    width: (n.data?.width as number) ?? (n.width ?? undefined),
    height: (n.data?.height as number) ?? (n.height ?? undefined),
    mime: (n.data?.mime as string) ?? undefined,
    ext: (n.data?.ext as string) ?? undefined,
    parentZoneId: (n.data?.parentZoneId as string) ?? null,
    researchAction: n.data?.researchAction === true,
    actionDone: n.data?.actionDone === true,
    investigationClueId: typeof n.data?.investigationClueId === 'string' ? n.data.investigationClueId : undefined,
    investigationCategory: typeof n.data?.investigationCategory === 'string' ? n.data.investigationCategory : undefined,
    investigationColumns: Array.isArray(n.data?.investigationColumns) ? n.data.investigationColumns.filter((v): v is string => typeof v === 'string') : undefined
  }
  const node: Node<BoardNodeData> = {
    id: n.id,
    type: n.kind,
    position: { x: n.posX, y: n.posY },
    data,
    zIndex: n.kind === 'zone' ? Z_ZONE : Z_NODE
  }
  if (n.kind === 'zone') node.style = { width: data.width ?? ZONE.width, height: data.height ?? ZONE.height }
  return node
}

function toBoardNode(n: Node<BoardNodeData>, boardId = activeBoardId): BoardNode {
  const data: Record<string, unknown> = {}
  if (n.data.color) data.color = n.data.color
  if (n.data.width) data.width = n.data.width
  if (n.data.height) data.height = n.data.height
  if (n.data.mime) data.mime = n.data.mime
  if (n.data.ext) data.ext = n.data.ext
  if (n.data.parentZoneId) data.parentZoneId = n.data.parentZoneId
  if (n.data.researchAction) {
    data.researchAction = true
    data.actionDone = n.data.actionDone === true
  }
  if (n.data.investigationClueId) data.investigationClueId = n.data.investigationClueId
  if (n.data.investigationCategory) data.investigationCategory = n.data.investigationCategory
  if (n.data.investigationColumns) data.investigationColumns = n.data.investigationColumns
  return {
    id: n.id,
    boardId,
    kind: n.data.kind,
    refId: n.data.refId,
    label: n.data.label,
    content: n.data.content,
    posX: n.position.x,
    posY: n.position.y,
    width: (n.data.width as number) ?? (n.measured?.width as number) ?? null,
    height: (n.data.height as number) ?? (n.measured?.height as number) ?? null,
    data
  }
}

function extOf(filePath: string): string {
  const m = filePath.toLowerCase().match(/\.([a-z0-9]+)$/)
  return m ? m[1] : ''
}

/** Build an evidence (image) or document node from an imported record. */
function fileNode(
  d: { id: string; title: string; mimeType: string | null; filePath: string },
  position: { x: number; y: number }
): Node<BoardNodeData> {
  const mime = d.mimeType ?? 'application/octet-stream'
  const isImage = mime.startsWith('image/')
  const kind: BoardNodeKind = isImage ? 'evidence' : 'document'
  return {
    id: newId(isImage ? 'evi' : 'doc'),
    type: kind,
    position,
    zIndex: Z_NODE,
    data: {
      kind,
      refId: d.id,
      label: d.title,
      content: null,
      mime,
      ext: extOf(d.filePath),
      width: isImage ? 220 : 176
    }
  }
}

function toRfEdge(e: BoardEdge): Edge {
  return {
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: (e.data?.sourceHandle as string) ?? undefined,
    targetHandle: (e.data?.targetHandle as string) ?? undefined,
    label: e.label ?? undefined,
    type: 'smoothstep',
    zIndex: Z_EDGE,
    data: {
      certainty: (e.data?.certainty as EdgeCertainty) ?? 'verified',
      color: (e.data?.color as string) ?? undefined
    }
  }
}

function toBoardEdge(e: Edge, boardId = activeBoardId): BoardEdge {
  return {
    id: e.id,
    boardId,
    source: e.source,
    target: e.target,
    label: typeof e.label === 'string' && e.label ? e.label : null,
    data: {
      certainty: (e.data?.certainty as EdgeCertainty) ?? 'verified',
      sourceHandle: e.sourceHandle ?? null,
      targetHandle: e.targetHandle ?? null,
      color: (e.data?.color as string) ?? null
    }
  }
}

// ---- Zone grouping helpers (containment by node centre) ----
interface Rect {
  x: number
  y: number
  w: number
  h: number
}
// Reserve pending batches without publishing unfinished nodes to React Flow.
const pendingInvestigations = new Map<string, { boardId: string; rect: Rect; nodes: Set<string>; edges: Set<string> }>()
const INVESTIGATION_WIDTH = 300
const INVESTIGATION_GAP = 56
const INVESTIGATION_PADDING = 36
function estimatedLines(value: string | null, width: number, glyphWidth = 8): number {
  const capacity = Math.max(1, Math.floor(width / glyphWidth))
  return (value || '').split('\n').reduce((total, paragraph) => {
    let lines = 1, occupied = 0
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (occupied && occupied + 1 + word.length > capacity) { lines++; occupied = 0 }
      let length = word.length
      if (occupied) occupied++
      while (length > capacity) { lines++; length -= capacity }
      occupied += length
    }
    return total + lines
  }, 0)
}
function investigationHeight(kind: BoardNodeKind, label: string | null, content: string | null, action = false, refId?: string | null): number {
  const textWidth = INVESTIGATION_WIDTH - 32
  const title = estimatedLines(label, textWidth, 7.5) * 20
  const body = estimatedLines(content, textWidth, 7) * 20
  if (kind === 'person') {
    const person = refId ? useAppStore.getState().peopleById.get(refId) : undefined
    const logs = refId ? useAppStore.getState().researchByPerson.get(refId)?.length ?? 0 : 0
    const vitalRows = person ? Number(!!(person.birthDate || person.birthPlace)) + Number(!!(person.deathDate || person.deathPlace || person.deceased)) + Number(!!person.occupation?.trim()) : 1
    const header = 22 + Math.max(48, estimatedLines(label, 216, 7.5) * 18 + vitalRows * 16 + 4)
    const context = content ? 17 + estimatedLines(content, 276, 6.5) * 20 : 0
    const research = person && logs ? 28 + Math.min(logs, 3) * 18 + (logs > 3 ? 14 : 0) : 0
    return header + context + research + 8
  }
  if (kind === 'mystery') return 118 + title + (content ? body + 20 : 0)
  if (kind === 'evidence') return 340 + title
  if (kind === 'document') return 210 + title
  const noteHeader = 8 + estimatedLines(label, 260, 6.8) * 16
  const noteBody = Math.min(320, Math.max(80, 16 + estimatedLines(content, 276, 7.2) * 20))
  return noteHeader + noteBody + (action ? 36 : 0) + 8
}
function nodeRect(node: Node<BoardNodeData>): Rect {
  return {
    x: node.position.x, y: node.position.y,
    w: node.measured?.width ?? node.data.width ?? 240,
    h: node.measured?.height ?? node.data.height ?? 180
  }
}
function intersects(a: Rect, b: Rect, gap = 0): boolean {
  return a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y
}
/** A place for something this large, as near to the point as the rest leaves room. */
function freeRect(center: Point, w: number, h: number, occupied: Rect[]): Rect {
  const wanted = { x: center.x - w / 2, y: center.y - h / 2, w, h }
  const isFree = (r: Rect): boolean => !occupied.some((o) => intersects(r, o, 80))
  if (isFree(wanted)) return wanted
  const distance = (r: Rect): number => Math.hypot(r.x - wanted.x, r.y - wanted.y)
  const beside = occupied.flatMap((o) => [
    { ...wanted, x: o.x + o.w + 96 },
    { ...wanted, x: o.x - w - 96 },
    { ...wanted, y: o.y + o.h + 96 },
    { ...wanted, y: o.y - h - 96 }
  ])
  const [nearest] = beside.filter(isFree).sort((a, b) => distance(a) - distance(b))
  return nearest ?? { ...wanted, x: Math.max(...occupied.map((o) => o.x + o.w)) + 96 }
}
/**
 * Where a new card goes in what is seen of the board: the place nearest to the middle where
 * it covers no other. It looks in columns, so that cards added one by one line up.
 */
export function freePlace(view: Rect): Point {
  const { width: w, height: h } = CARD
  const cards = useBoardStore.getState().nodes.filter((n) => n.type !== 'zone').map(nodeRect)
  const middle = { x: view.x + (view.w - w) / 2, y: view.y + (view.h - h) / 2 }
  const steps = (room: number, step: number): number[] => {
    const n = Math.max(0, Math.floor(room / 2 / step))
    return Array.from({ length: 2 * n + 1 }, (_, i) => (i - n) * step)
  }
  const free = steps(view.w - w, w + 32)
    .flatMap((x) => steps(view.h - h, 48).map((y) => ({ x, y })))
    .sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))
    .map(({ x, y }) => ({ x: middle.x + x, y: middle.y + y }))
    .find((place) => !cards.some((card) => intersects({ ...place, w, h }, card, 16)))
  // No room: on top of the others, but not exactly on the last one.
  return free ?? { x: middle.x + (Math.random() - 0.5) * 120, y: middle.y + (Math.random() - 0.5) * 120 }
}
function zoneRect(z: Node<BoardNodeData>): Rect {
  return { x: z.position.x, y: z.position.y, w: z.data.width ?? ZONE.width, h: z.data.height ?? ZONE.height }
}
function centerInside(n: Node<BoardNodeData>, r: Rect): boolean {
  const w = (n.measured?.width as number) ?? n.data.width ?? 200
  const h = (n.measured?.height as number) ?? 120
  const cx = n.position.x + w / 2
  const cy = n.position.y + h / 2
  return cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h
}

/** Pins imported files to the board, one a little below the other. */
function pin(docs: Parameters<typeof fileNode>[0][], { x, y }: Point): void {
  const nodes = docs.map((d, i) => fileNode(d, { x: x + i * 40, y: y + i * 40 }))
  useBoardStore.setState((s) => ({ nodes: [...s.nodes, ...nodes] }))
  for (const node of nodes) void window.api.board.saveNode(toBoardNode(node))
}

export const useBoardStore = create<BoardStore>((set, get) => ({
  nodes: [],
  edges: [],
  boardMode: ((): BoardMode => {
    const m = localStorage.getItem(MODE_KEY)
    return m === 'flat' ? 'flat' : 'corkboard'
  })(),
  loaded: false,
  boards: [],
  currentBoardId: activeBoardId,
  connecting: false,
  editingNodeId: null,
  spotlightId: null,
  pendingSpotlightId: null,

  setBoardMode: (boardMode) => {
    localStorage.setItem(MODE_KEY, boardMode)
    set({ boardMode })
  },
  setConnecting: (connecting) => set({ connecting }),
  requestEdit: (editingNodeId) => set({ editingNodeId }),
  setSpotlight: (spotlightId) => set({ spotlightId }),

  prepareFocus: (boardId, nodeId) => {
    activeBoardId = boardId
    localStorage.setItem(BOARD_KEY, boardId)
    set({ currentBoardId: boardId, loaded: false, pendingSpotlightId: nodeId })
  },

  load: async () => {
    const boardId = activeBoardId
    const version = ++boardLoadVersion
    const state = await window.api.board.get(boardId)
    if (get().currentBoardId !== boardId || version !== boardLoadVersion) return
    // Self-heal: drop any edge whose endpoint node is gone. React Flow can't
    // render or select such an edge, so without this it would linger in the DB
    // forever as an invisible, un-removable "thread". Purge it here (state + DB).
    const nodeIds = new Set(state.nodes.map((n) => n.id))
    const orphans = state.edges.filter((e) => !nodeIds.has(e.source) || !nodeIds.has(e.target))
    for (const e of orphans) window.api.board.removeEdge(e.id)
    const batches = [...pendingInvestigations.values()].filter(batch => batch.boardId === boardId)
    const pendingNodes = new Set(batches.flatMap(batch => [...batch.nodes]))
    const pendingEdges = new Set(batches.flatMap(batch => [...batch.edges]))
    const liveEdges = state.edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target) && !pendingEdges.has(e.id) && !pendingNodes.has(e.source) && !pendingNodes.has(e.target))
    set({
      nodes: state.nodes.filter(node => !pendingNodes.has(node.id)).map(toRfNode),
      edges: liveEdges.map(toRfEdge),
      spotlightId: get().pendingSpotlightId,
      pendingSpotlightId: null,
      loaded: true
    })
  },

  loadBoards: async () => {
    const boards = await window.api.boards.list()
    if (!boards.some((b) => b.id === activeBoardId)) {
      activeBoardId = boards[0]?.id ?? 'main'
      localStorage.setItem(BOARD_KEY, activeBoardId)
    }
    set({ boards, currentBoardId: activeBoardId })
    await get().load()
  },

  switchBoard: async (id) => {
    activeBoardId = id
    localStorage.setItem(BOARD_KEY, id)
    set({ currentBoardId: id, loaded: false, spotlightId: null })
    await get().load()
  },

  createBoard: async (name) => {
    const board = await window.api.boards.create(name)
    set({ boards: [...get().boards, board] })
    await get().switchBoard(board.id)
  },

  renameBoard: async (id, name) => {
    await window.api.boards.rename(id, name)
    set({ boards: get().boards.map((b) => (b.id === id ? { ...b, name } : b)) })
  },

  removeBoard: async (id) => {
    await window.api.boards.remove(id)
    const boards = get().boards.filter((b) => b.id !== id)
    set({ boards })
    if (get().currentBoardId === id) await get().switchBoard(boards[0]?.id ?? 'main')
  },

  duplicateBoard: async (id, name) => {
    const board = await window.api.boards.duplicate(id, name)
    set({ boards: [...get().boards, board] })
    await get().switchBoard(board.id)
  },

  organize: () => {
    // Zones stay where they are, and so does all that lies in one.
    const cards = new Map(
      get()
        .nodes.filter((n) => n.data.kind !== 'zone' && !n.data.parentZoneId)
        .map((n) => [n.id, nodeRect(n)])
    )
    if (!cards.size) return Promise.resolve()
    const graph = new dagre.graphlib.Graph()
    graph.setGraph({ rankdir: 'TB', nodesep: 70, ranksep: 110 })
    graph.setDefaultEdgeLabel(() => ({}))
    for (const [id, { w, h }] of cards) graph.setNode(id, { width: w, height: h })
    const tied = new Set<string>()
    for (const { source, target } of get().edges) {
      if (!cards.has(source) || !cards.has(target)) continue
      graph.setEdge(source, target)
      tied.add(source).add(target)
    }
    // What no thread ties would stand in one long row; unseen threads hang it up in columns.
    const loose = [...cards.keys()].filter((id) => !tied.has(id))
    const columns = Math.ceil(Math.sqrt(loose.length))
    loose.slice(columns).forEach((id, i) => graph.setEdge(loose[i], id))
    dagre.layout(graph)

    // About where they were, but not over a zone.
    const all = [...cards.values()]
    const middle = {
      x: (Math.min(...all.map((r) => r.x)) + Math.max(...all.map((r) => r.x + r.w))) / 2,
      y: (Math.min(...all.map((r) => r.y)) + Math.max(...all.map((r) => r.y + r.h))) / 2
    }
    const zones = get().nodes.filter((n) => n.data.kind === 'zone')
    const { width = 0, height = 0 } = graph.graph()
    const place = freeRect(middle, width, height, zones.map(zoneRect))

    const began = performance.now()
    const duration = useSettings.getState().animations ? 680 : 1
    return new Promise((arrived) => {
      const move = (): void => {
        const time = Math.min(1, (performance.now() - began) / duration)
        const part = 1 - (1 - time) ** 3
        const between = (from: number, to: number): number => from + (to - from) * part
        set({
          nodes: get().nodes.map((n) => {
            const card = cards.get(n.id)
            if (!card) return n
            const { x, y } = graph.node(n.id)
            return {
              ...n,
              position: {
                x: between(card.x, place.x + x - card.w / 2),
                y: between(card.y, place.y + y - card.h / 2)
              }
            }
          })
        })
        if (time < 1) return void requestAnimationFrame(move)
        for (const id of cards.keys()) get().persistNode(id)
        arrived()
      }
      requestAnimationFrame(move)
    })
  },

  onNodesChange: (changes) => {
    const prev = get().nodes
    let next = applyNodeChanges(changes, prev) as Node<BoardNodeData>[]

    // Dragging a zone drags its members (membership is persistent, not transient).
    for (const c of changes) {
      if (c.type !== 'position' || !c.position) continue
      const zone = prev.find((n) => n.id === c.id)
      if (!zone || zone.data.kind !== 'zone') continue
      const dx = c.position.x - zone.position.x
      const dy = c.position.y - zone.position.y
      if (!dx && !dy) continue
      next = next.map((n) =>
        n.id !== zone.id && n.data.parentZoneId === zone.id
          ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } }
          : n
      )
    }
    set({ nodes: next })

    for (const c of changes) {
      if (c.type === 'position' && c.dragging === false) {
        const node = get().nodes.find((n) => n.id === c.id)
        if (node?.data.kind === 'zone') {
          get().persistNode(node.id)
          get().nodes.forEach((n) => {
            if (n.data.parentZoneId === node.id) get().persistNode(n.id)
          })
        } else if (node) {
          // (Re)assign zone membership from where the node was dropped, so it
          // stays put inside that zone afterwards (incl. through Magic Organize).
          const host = get()
            .nodes.filter((n) => n.data.kind === 'zone')
            .find((z) => centerInside(node, zoneRect(z)))
          const newParent = host?.id ?? null
          if (newParent !== (node.data.parentZoneId ?? null)) {
            get().updateNodeData(node.id, { parentZoneId: newParent })
          }
          get().persistNode(node.id)
        }
      }
    }
  },

  onEdgesChange: (changes) => set({ edges: applyEdgeChanges(changes, get().edges) }),

  onConnect: (conn) => {
    const id = newId('edge')
    const edge: Edge = {
      id,
      source: conn.source!,
      target: conn.target!,
      sourceHandle: conn.sourceHandle ?? undefined,
      targetHandle: conn.targetHandle ?? undefined,
      type: 'smoothstep',
      zIndex: Z_EDGE,
      data: { certainty: 'verified' as EdgeCertainty }
    }
    set({ edges: addEdge(edge, get().edges) })
    window.api.board.saveEdge(toBoardEdge(edge))
  },

  updateNodeData: (id, patch) => {
    set({ nodes: get().nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)) })
  },

  persistNode: (id) => {
    const node = get().nodes.find((n) => n.id === id)
    if (node) window.api.board.saveNode(toBoardNode(node))
  },

  saveNodeData: (id, patch) => {
    get().updateNodeData(id, patch)
    get().persistNode(id)
  },

  setResearchActionDone: async (id, done) => {
    const boardId = get().currentBoardId
    const node = get().nodes.find(item => item.id === id)
    if (!node?.data.researchAction) return
    // Keep the previous state visible until durable persistence succeeds. A
    // rejected IPC leaves the checkbox and zone progress exactly as they were.
    await window.api.board.saveNode(toBoardNode({ ...node, data: { ...node.data, actionDone: done } }, boardId))
    if (get().currentBoardId === boardId) {
      boardLoadVersion++
      get().updateNodeData(id, { actionDone: done })
    }
  },

  changeEdge: (id, { label, ...data }) => {
    const change = (e: Edge): Edge => ({ ...e, label: label ?? e.label, data: { ...e.data, ...data } })
    const edges = get().edges.map((e) => (e.id === id ? change(e) : e))
    set({ edges })
    const edge = edges.find((e) => e.id === id)
    if (edge) window.api.board.saveEdge(toBoardEdge(edge))
  },

  add: (kind, position, data) => {
    const zone = kind === 'zone'
    const node: Node<BoardNodeData> = {
      id: newId(kind),
      type: kind,
      position,
      zIndex: zone ? Z_ZONE : Z_NODE,
      style: zone ? ZONE : undefined,
      data: { kind, refId: null, label: null, content: null, ...(zone && ZONE), ...data }
    }
    set({ nodes: [...get().nodes, node], editingNodeId: data ? null : node.id })
    window.api.board.saveNode(toBoardNode(node))
  },

  addDocuments: async (position) => pin(await window.api.documents.import(), position),

  addDroppedFiles: async (paths, position) => pin(await window.api.documents.importPaths(paths), position),

  addPastedImage: async (dataUrl, position) => {
    const doc = await window.api.documents.importDataUrl(dataUrl)
    if (doc) pin([doc], position)
  },

  remove: (ids) => {
    const { nodes, edges, currentBoardId: boardId } = get()
    const gone = new Set(ids)
    const cut = (e: Edge): boolean => gone.has(e.id) || gone.has(e.source) || gone.has(e.target)
    const taken = { boardId, nodes: nodes.filter((n) => gone.has(n.id)), edges: edges.filter(cut) }
    set({ nodes: nodes.filter((n) => !gone.has(n.id)), edges: edges.filter((e) => !cut(e)), spotlightId: null })
    for (const n of taken.nodes) window.api.board.removeNode(n.id)
    for (const e of taken.edges) window.api.board.removeEdge(e.id)
    return taken
  },

  putBack: ({ boardId, nodes, edges }) => {
    if (get().currentBoardId === boardId) {
      set((s) => ({ nodes: [...s.nodes, ...nodes], edges: [...s.edges, ...edges] }))
    }
    for (const n of nodes) window.api.board.saveNode(toBoardNode(n, boardId))
    for (const e of edges) window.api.board.saveEdge(toBoardEdge(e, boardId))
  },

  assembleInvestigation: async (plan, center) => {
    const boardId = get().currentBoardId
    const zoneId = newId('zone')
    const created: Node<BoardNodeData>[] = []
    const offsets = [76, 76, 76]
    const mkNode = (
      kind: BoardNodeKind,
      label: string | null,
      content: string | null,
      column: number,
      extra: Partial<BoardNodeData> = {}
    ): Node<BoardNodeData> => {
      const height = investigationHeight(kind, label, content, extra.researchAction, extra.refId)
      const node: Node<BoardNodeData> = {
        id: newId(kind),
        type: kind,
        position: { x: INVESTIGATION_PADDING + column * (INVESTIGATION_WIDTH + INVESTIGATION_GAP), y: offsets[column] },
        zIndex: Z_NODE,
        data: { kind, refId: null, label, content, width: INVESTIGATION_WIDTH, height, parentZoneId: zoneId, ...extra }
      }
      offsets[column] += height + 28
      created.push(node)
      return node
    }
    const question = mkNode(plan.questionKind ?? 'mystery', plan.mysteryLabel, plan.mysteryContent, 0, { investigationCategory: 'question' })
    const anchor = mkNode('person', plan.anchor.label, null, 0, { refId: plan.anchor.id, investigationCategory: 'anchor' })
    const clueNodes = plan.clues.map(clue => {
      const category = clue.category ?? (clue.kind === 'person' ? 'people' : clue.kind === 'note' ? 'research' : 'sources')
      const column = category === 'actions' ? 2 : category === 'people' || category === 'facts' ? 0 : 1
      return mkNode(clue.kind, clue.label || null, clue.content ?? null, column, {
        refId: clue.refId ?? null, mime: clue.mime, ext: clue.ext,
        investigationClueId: clue.id,
        investigationCategory: category,
        ...(category === 'actions' ? { researchAction: true, actionDone: false } : {})
      })
    })
    const width = INVESTIGATION_WIDTH * 3 + INVESTIGATION_GAP * 2 + INVESTIGATION_PADDING * 2
    const height = Math.max(...offsets) + INVESTIGATION_PADDING
    const occupied = [
      ...get().nodes.map(nodeRect),
      ...[...pendingInvestigations.values()].filter(batch => batch.boardId === boardId).map(batch => batch.rect)
    ]
    const rect = freeRect(center, width, height, occupied)
    for (const node of created) node.position = { x: node.position.x + rect.x, y: node.position.y + rect.y }
    const zone: Node<BoardNodeData> = {
      id: zoneId, type: 'zone', position: { x: rect.x, y: rect.y }, zIndex: Z_ZONE,
      style: { width, height },
      data: { kind: 'zone', refId: null, label: plan.zoneTitle, content: null, color: '#0f766e', width, height,
        investigationColumns: plan.columnTitles ? [plan.columnTitles.people, plan.columnTitles.sources, plan.columnTitles.actions] : undefined }
    }
    created.unshift(zone)
    const edges: Edge[] = []
    const mkEdge = (source: string, target: string, certainty: EdgeCertainty, label?: string): void => {
      edges.push({ id: newId('edge'), source, target, label, type: 'smoothstep', zIndex: Z_EDGE, data: { certainty } })
    }
    // This associates the question with its subject; it never certifies a
    // missing relationship merely because a person card is present.
    mkEdge(question.id, anchor.id, 'theory', plan.anchorEdgeLabel)
    clueNodes.forEach((node, i) => mkEdge(question.id, node.id, plan.clues[i].edgeCertainty ?? 'theory', plan.clues[i].edgeLabel))
    pendingInvestigations.set(zoneId, { boardId, rect, nodes: new Set(created.map(node => node.id)), edges: new Set(edges.map(edge => edge.id)) })
    const attemptedNodes: string[] = []
    const attemptedEdges: string[] = []
    try {
      // Include the in-flight ID in cleanup: an IPC may reject after the
      // database has accepted its write. Never touch pre-existing objects.
      for (const node of created) {
        attemptedNodes.push(node.id)
        await window.api.board.saveNode(toBoardNode(node, boardId))
      }
      for (const edge of edges) {
        attemptedEdges.push(edge.id)
        await window.api.board.saveEdge(toBoardEdge(edge, boardId))
      }
      if (get().currentBoardId === boardId) {
        boardLoadVersion++
        set(state => ({ nodes: [...state.nodes, ...created], edges: [...state.edges, ...edges] }))
      }
      return created.map(node => node.id)
    } catch (error) {
      const edgeCleanup = await Promise.allSettled(attemptedEdges.map(id => window.api.board.removeEdge(id)))
      const nodeCleanup = await Promise.allSettled(attemptedNodes.map(id => window.api.board.removeNode(id)))
      const failures = [...edgeCleanup, ...nodeCleanup].filter(result => result.status === 'rejected')
      if (failures.length) throw new AggregateError([error, ...failures.map(result => (result as PromiseRejectedResult).reason)], 'Investigation could not be saved or completely rolled back')
      throw error
    } finally {
      pendingInvestigations.delete(zoneId)
    }
  }
}))

/** What a board is called. The very first one is made before anybody could name it. */
export function useBoardName(): (board?: BoardMeta) => string {
  const { t } = useTranslation()
  return (board) => (!board || board.name === 'Board 1' ? `${t('boards.defaultName')} 1` : board.name)
}
