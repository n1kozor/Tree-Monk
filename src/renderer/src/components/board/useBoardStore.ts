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
  magicOrganize: () => void

  onNodesChange: (changes: NodeChange[]) => void
  onEdgesChange: (changes: EdgeChange[]) => void
  onConnect: (conn: Connection) => void
  updateNodeData: (id: string, patch: Partial<BoardNodeData>) => void
  persistNode: (id: string) => void
  setResearchActionDone: (id: string, done: boolean) => Promise<void>

  setEdgeColor: (id: string, color: string | null) => void
  setEdgeCertainty: (id: string, certainty: EdgeCertainty) => void
  setEdgeLabel: (id: string, label: string | null) => void
  removeEdge: (id: string) => void
  /** Remove every thread (edge) on the current board, keeping the nodes. */
  clearThreads: () => void
  /** Wipe the current board completely — every node and every thread. */
  clearBoard: () => void

  addNote: (position: { x: number; y: number }) => void
  addPerson: (position: { x: number; y: number }, person?: { id: string; label: string }) => void
  addMystery: (position: { x: number; y: number }) => void
  addZone: (position: { x: number; y: number }) => void
  addLink: (position: { x: number; y: number }) => void
  /** Drop a paper-style map snippet pinned to a geocoded place. */
  addMap: (position: { x: number; y: number }, place: { label: string; lat: number; lng: number }) => void
  addDocuments: (position: { x: number; y: number }) => Promise<void>
  addDroppedFiles: (paths: string[], position: { x: number; y: number }) => Promise<void>
  addPastedImage: (dataUrl: string, position: { x: number; y: number }) => Promise<void>
  removeNode: (id: string) => void
  /** Wizard: drop a whole investigation cluster (zone + mystery + clues + threads). */
  assembleInvestigation: (plan: InvestigationPlan, center: { x: number; y: number }) => Promise<string[]>
}

const newId = (prefix: string): string => `${prefix}_${crypto.randomUUID()}`

// Stacking: zones (paper) sit BELOW the string edges (zIndex 1), and all other
// nodes sit above the strings. So threads are always visible over a zone.
const Z_ZONE = 0
const Z_NODE = 2
const Z_EDGE = 1

function toRfNode(n: BoardNode): Node<BoardNodeData> {
  const data: BoardNodeData = {
    kind: n.kind,
    refId: n.refId,
    label: n.label,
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
  if (n.kind === 'zone') node.style = { width: data.width ?? 360, height: data.height ?? 240 }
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
    style: e.data?.color ? { stroke: e.data.color as string } : undefined,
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
    label: typeof e.label === 'string' ? e.label : null,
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
function freeInvestigationRect(center: { x: number; y: number }, width: number, height: number, occupied: Rect[]): Rect {
  const start = { x: center.x - width / 2, y: center.y - height / 2, w: width, h: height }
  if (!occupied.some(rect => intersects(start, rect, 80))) return start
  for (let ring = 1; ring <= 8; ring++) {
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]]) {
      const candidate = { ...start, x: start.x + dx * ring * (width + 96), y: start.y + dy * ring * (height + 96) }
      if (!occupied.some(rect => intersects(candidate, rect, 80))) return candidate
    }
  }
  return { ...start, x: Math.max(start.x, ...occupied.map(rect => rect.x + rect.w)) + 96 }
}
function zoneRect(z: Node<BoardNodeData>): Rect {
  return { x: z.position.x, y: z.position.y, w: z.data.width ?? 360, h: z.data.height ?? 240 }
}
function centerInside(n: Node<BoardNodeData>, r: Rect): boolean {
  const w = (n.measured?.width as number) ?? n.data.width ?? 200
  const h = (n.measured?.height as number) ?? 120
  const cx = n.position.x + w / 2
  const cy = n.position.y + h / 2
  return cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h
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

  /** "Magic Organize" — dagre hierarchical layout, animated into place. Zones stay put. */
  magicOrganize: () => {
    // Leave zones AND anything already filed inside a zone untouched.
    const nodes = get().nodes.filter((n) => n.data.kind !== 'zone' && !n.data.parentZoneId)
    if (!nodes.length) return
    const dim = (n: Node<BoardNodeData>): { w: number; h: number } => ({
      w: (n.measured?.width as number) ?? n.data.width ?? 220,
      h: (n.measured?.height as number) ?? 110
    })
    const g = new dagre.graphlib.Graph()
    g.setGraph({ rankdir: 'TB', nodesep: 70, ranksep: 110, marginx: 40, marginy: 40 })
    g.setDefaultEdgeLabel(() => ({}))
    for (const n of nodes) {
      const { w, h } = dim(n)
      g.setNode(n.id, { width: w, height: h })
    }
    for (const e of get().edges) if (g.hasNode(e.source) && g.hasNode(e.target)) g.setEdge(e.source, e.target)
    dagre.layout(g)

    const targets = new Map(
      nodes.map((n) => {
        const p = g.node(n.id)
        const { w, h } = dim(n)
        return [n.id, { x: p.x - w / 2, y: p.y - h / 2 }]
      })
    )
    const starts = new Map(get().nodes.map((n) => [n.id, { ...n.position }]))
    const t0 = performance.now()
    const dur = 680
    const tick = (): void => {
      const t = Math.min(1, (performance.now() - t0) / dur)
      const e = 1 - Math.pow(1 - t, 3)
      set({
        nodes: get().nodes.map((n) => {
          const s = starts.get(n.id)
          const tg = targets.get(n.id)
          if (!s || !tg) return n
          return { ...n, position: { x: s.x + (tg.x - s.x) * e, y: s.y + (tg.y - s.y) * e } }
        })
      })
      if (t < 1) requestAnimationFrame(tick)
      else nodes.forEach((n) => get().persistNode(n.id))
    }
    requestAnimationFrame(tick)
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
      if (c.type === 'remove') window.api.board.removeNode(c.id)
    }
  },

  onEdgesChange: (changes) => {
    set({ edges: applyEdgeChanges(changes, get().edges) })
    for (const c of changes) if (c.type === 'remove') window.api.board.removeEdge(c.id)
  },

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

  setEdgeColor: (id, color) => {
    const edges = get().edges.map((e) =>
      e.id === id
        ? {
            ...e,
            style: color ? { ...e.style, stroke: color } : { ...e.style, stroke: undefined },
            data: { ...e.data, color: color ?? undefined }
          }
        : e
    )
    set({ edges })
    const edge = edges.find((e) => e.id === id)
    if (edge) window.api.board.saveEdge(toBoardEdge(edge))
  },

  setEdgeCertainty: (id, certainty) => {
    const edges = get().edges.map((e) => (e.id === id ? { ...e, data: { ...e.data, certainty } } : e))
    set({ edges })
    const edge = edges.find((e) => e.id === id)
    if (edge) window.api.board.saveEdge(toBoardEdge(edge))
  },

  setEdgeLabel: (id, label) => {
    const edges = get().edges.map((e) => (e.id === id ? { ...e, label: label ?? undefined } : e))
    set({ edges })
    const edge = edges.find((e) => e.id === id)
    if (edge) window.api.board.saveEdge(toBoardEdge(edge))
  },

  removeEdge: (id) => {
    set({ edges: get().edges.filter((e) => e.id !== id) })
    window.api.board.removeEdge(id)
  },

  clearThreads: () => {
    const ids = get().edges.map((e) => e.id)
    set({ edges: [] })
    for (const id of ids) window.api.board.removeEdge(id)
  },

  clearBoard: () => {
    const nodeIds = get().nodes.map((n) => n.id)
    const edgeIds = get().edges.map((e) => e.id)
    set({ nodes: [], edges: [], spotlightId: null })
    // removeNode also drops the node's edges in the DB; clear any that were
    // left unconnected (shouldn't happen, but keeps the table spotless).
    for (const id of nodeIds) window.api.board.removeNode(id)
    for (const id of edgeIds) window.api.board.removeEdge(id)
  },

  addNote: (position) => {
    const node: Node<BoardNodeData> = {
      id: newId('note'),
      type: 'note',
      position,
      zIndex: Z_NODE,
      data: { kind: 'note', refId: null, label: null, content: '' }
    }
    set({ nodes: [...get().nodes, node] })
    window.api.board.saveNode(toBoardNode(node))
  },

  addPerson: (position, person) => {
    const node: Node<BoardNodeData> = {
      id: newId('person'),
      type: 'person',
      position,
      zIndex: Z_NODE,
      data: {
        kind: 'person',
        refId: person?.id ?? null,
        label: person?.label ?? 'New person',
        content: null
      }
    }
    set({ nodes: [...get().nodes, node] })
    window.api.board.saveNode(toBoardNode(node))
  },

  addMystery: (position) => {
    const node: Node<BoardNodeData> = {
      id: newId('myst'),
      type: 'mystery',
      position,
      zIndex: Z_NODE,
      data: { kind: 'mystery', refId: null, label: 'Unknown', content: null }
    }
    set({ nodes: [...get().nodes, node] })
    window.api.board.saveNode(toBoardNode(node))
  },

  addLink: (position) => {
    // label = title, content = the URL.
    const node: Node<BoardNodeData> = {
      id: newId('link'),
      type: 'link',
      position,
      zIndex: Z_NODE,
      data: { kind: 'link', refId: null, label: '', content: '' }
    }
    set({ nodes: [...get().nodes, node] })
    window.api.board.saveNode(toBoardNode(node))
  },

  addMap: (position, place) => {
    // label = place name, content = "lat,lng" (parsed by MapNode).
    const node: Node<BoardNodeData> = {
      id: newId('map'),
      type: 'map',
      position,
      zIndex: Z_NODE,
      data: {
        kind: 'map',
        refId: null,
        label: place.label,
        content: `${place.lat},${place.lng}`,
        width: 260,
        height: 200
      }
    }
    set({ nodes: [...get().nodes, node] })
    window.api.board.saveNode(toBoardNode(node))
  },

  addZone: (position) => {
    const node: Node<BoardNodeData> = {
      id: newId('zone'),
      type: 'zone',
      position,
      zIndex: Z_ZONE,
      style: { width: 360, height: 240 },
      data: { kind: 'zone', refId: null, label: 'Investigation Zone', content: null, color: '#6366f1', width: 360, height: 240 }
    }
    // Prepend so it renders beneath existing nodes.
    set({ nodes: [node, ...get().nodes] })
    window.api.board.saveNode(toBoardNode(node))
  },

  addDocuments: async (position) => {
    const docs = await window.api.documents.import()
    if (!docs.length) return
    const newNodes = docs.map((d, i) => {
      const node = fileNode(d, { x: position.x + i * 40, y: position.y + i * 40 })
      window.api.board.saveNode(toBoardNode(node))
      return node
    })
    set({ nodes: [...get().nodes, ...newNodes] })
  },

  addDroppedFiles: async (paths, position) => {
    if (!paths.length) return
    const docs = await window.api.documents.importPaths(paths)
    if (!docs.length) return
    const newNodes = docs.map((d, i) => {
      const node = fileNode(d, { x: position.x + i * 36, y: position.y + i * 36 })
      window.api.board.saveNode(toBoardNode(node))
      return node
    })
    set({ nodes: [...get().nodes, ...newNodes] })
  },

  addPastedImage: async (dataUrl, position) => {
    const doc = await window.api.documents.importDataUrl(dataUrl)
    if (!doc) return
    const node = fileNode(doc, position)
    set({ nodes: [...get().nodes, node] })
    window.api.board.saveNode(toBoardNode(node))
  },

  removeNode: (id) => {
    set({
      nodes: get().nodes.filter((n) => n.id !== id),
      edges: get().edges.filter((e) => e.source !== id && e.target !== id)
    })
    window.api.board.removeNode(id)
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
    const rect = freeInvestigationRect(center, width, height, occupied)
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
