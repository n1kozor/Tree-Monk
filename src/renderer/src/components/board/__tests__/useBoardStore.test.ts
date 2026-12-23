import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BoardEdge, BoardNode } from '@shared/types'
import type { InvestigationPlan } from '@/lib/boardWizard'
import { CARD, freePlace, useBoardStore } from '../useBoardStore'

const nodes = new Map<string, BoardNode>()
const edges = new Map<string, BoardEdge>()
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value))
const saveNode = vi.fn(async (node: BoardNode) => { nodes.set(node.id, copy(node)) })
const saveEdge = vi.fn(async (edge: BoardEdge) => { edges.set(edge.id, copy(edge)) })
const removeNode = vi.fn(async (id: string) => {
  nodes.delete(id)
  for (const [edgeId, edge] of edges) if (edge.source === id || edge.target === id) edges.delete(edgeId)
})
const removeEdge = vi.fn(async (id: string) => { edges.delete(id) })
const getBoard = vi.fn(async (id: string) => ({
  nodes: [...nodes.values()].filter(node => node.boardId === id).map(copy),
  edges: [...edges.values()].filter(edge => edge.boardId === id).map(copy)
}))
const existing: BoardNode = {
  id: 'existing', boardId: 'main', kind: 'note', refId: null,
  label: 'Existing evidence', content: 'Keep this', posX: -300, posY: -300,
  width: 600, height: 600, data: { width: 600, height: 600 }
}
const existingEdge: BoardEdge = { id: 'existing-edge', boardId: 'main', source: 'existing', target: 'existing', label: 'Keep this', data: {} }
const plan = (): InvestigationPlan => ({
  zoneTitle: 'Az apa születési bejegyzése', mysteryLabel: 'Ki az apa?', mysteryContent: 'Nincs rögzített apa.',
  questionKind: 'mystery', alerts: [], anchor: { id: 'anchor-person', label: 'Kovács Anna' },
  anchorEdgeLabel: 'Vizsgált személy', columnTitles: { people: 'Személyek és tények', sources: 'Források és kutatás', actions: 'Következő lépések' },
  clues: [
    { id: 'person:mother', category: 'people', kind: 'person', label: 'Kiss Mária', content: 'Ismert anya', refId: 'mother', edgeCertainty: 'verified', edgeLabel: 'Rögzített rokon' },
    { id: 'facts:birth', category: 'facts', kind: 'note', label: 'Születés', content: 'Hosszúhelynév'.repeat(120) },
    { id: 'document:source', category: 'sources', kind: 'document', label: 'Anyakönyv', content: 'A kapcsolódó forrás', refId: 'source', mime: 'application/pdf', ext: 'pdf' },
    { id: 'research:negative', category: 'research', kind: 'note', label: 'Korábbi kutatás', content: 'Az 1880-as kötetben nem található.' },
    { id: 'action:birth', category: 'actions', kind: 'note', label: 'Keressük meg a bejegyzést', content: 'Vizsgáljuk meg a szomszédos települést.' }
  ]
})
function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}

beforeEach(async () => {
  vi.clearAllMocks()
  saveNode.mockImplementation(async node => { nodes.set(node.id, copy(node)) })
  saveEdge.mockImplementation(async edge => { edges.set(edge.id, copy(edge)) })
  removeNode.mockImplementation(async id => {
    nodes.delete(id)
    for (const [edgeId, edge] of edges) if (edge.source === id || edge.target === id) edges.delete(edgeId)
  })
  removeEdge.mockImplementation(async id => { edges.delete(id) })
  nodes.clear(); edges.clear()
  nodes.set(existing.id, copy(existing)); edges.set(existingEdge.id, copy(existingEdge))
  Object.defineProperty(window, 'api', { configurable: true, value: { board: { get: getBoard, saveNode, saveEdge, removeNode, removeEdge } } })
  useBoardStore.getState().prepareFocus('main', '')
  useBoardStore.setState({ nodes: [], edges: [], loaded: false, pendingSpotlightId: null })
  await useBoardStore.getState().load()
})

describe('freePlace', () => {
  it('starts in the middle and fills what is in view before it covers anything', () => {
    useBoardStore.setState({ nodes: [] })
    const view = { x: -600, y: -400, w: 1200, h: 800 }
    const places = Array.from({ length: 9 }, () => {
      const place = freePlace(view)
      useBoardStore.getState().add('person', place, { height: CARD.height })
      return place
    })
    expect(places[0]).toEqual({ x: -CARD.width / 2, y: -CARD.height / 2 })
    for (const { x, y } of places) {
      expect(x >= -600 && x + CARD.width <= 600 && y >= -400 && y + CARD.height <= 400).toBe(true)
    }
    const covers = places.flatMap((a, i) =>
      places.slice(i + 1).filter((b) => Math.abs(a.x - b.x) < CARD.width && Math.abs(a.y - b.y) < CARD.height)
    )
    expect(covers).toEqual([])
    const tenth = freePlace(view)
    expect(Math.hypot(tenth.x - places[0].x, tenth.y - places[0].y)).toBeLessThan(90)
  })
})

describe('durable investigation assembly', () => {
  it('publishes the whole zone only after nodes and connections are saved', async () => {
    const gate = deferred()
    saveNode.mockImplementationOnce(async node => { nodes.set(node.id, copy(node)); await gate.promise })
    const pending = useBoardStore.getState().assembleInvestigation(plan(), { x: 0, y: 0 })
    expect(useBoardStore.getState().nodes.map(node => node.id)).toEqual(['existing'])
    // Reloading during a write must not reveal a half-built investigation.
    await useBoardStore.getState().load()
    expect(useBoardStore.getState().nodes.map(node => node.id)).toEqual(['existing'])
    expect(saveEdge).not.toHaveBeenCalled()
    gate.resolve()
    const ids = await pending
    expect(ids).toHaveLength(plan().clues.length + 3)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.every(id => /^[a-z]+_[0-9a-f]{8}-[0-9a-f]{4}-4/.test(id))).toBe(true)
    expect(useBoardStore.getState().nodes).toHaveLength(ids.length + 1)
    expect(saveEdge).toHaveBeenCalledTimes(plan().clues.length + 1)
    const subjectEdge = [...edges.values()].find(edge => edge.label === 'Vizsgált személy')!
    expect(subjectEdge.data.certainty).toBe('theory')
    expect([...edges.values()].find(edge => edge.label === 'Rögzített rokon')?.data.certainty).toBe('verified')
    expect([...nodes.values()].find(node => node.kind === 'zone')?.label).toBe(plan().zoneTitle)
  })

  it('rolls back only newly attempted IDs when a node write rejects after reaching storage', async () => {
    saveNode.mockImplementationOnce(async node => { nodes.set(node.id, copy(node)) })
      .mockImplementationOnce(async node => { nodes.set(node.id, copy(node)); throw new Error('disk full') })
    await expect(useBoardStore.getState().assembleInvestigation(plan(), { x: 0, y: 0 })).rejects.toThrow('disk full')
    expect([...nodes.values()]).toEqual([existing])
    expect([...edges.values()]).toEqual([existingEdge])
    expect(removeNode).toHaveBeenCalledTimes(2)
    expect(removeNode.mock.calls.every(([id]) => id !== existing.id)).toBe(true)
    expect(saveEdge).not.toHaveBeenCalled()
    expect(useBoardStore.getState().nodes.map(node => node.id)).toEqual(['existing'])
  })

  it('removes all new nodes and attempted edges when a connection write fails', async () => {
    saveEdge.mockImplementationOnce(async edge => { edges.set(edge.id, copy(edge)) })
      .mockImplementationOnce(async edge => { edges.set(edge.id, copy(edge)); throw new Error('connection rejected') })
    await expect(useBoardStore.getState().assembleInvestigation(plan(), { x: 0, y: 0 })).rejects.toThrow('connection rejected')
    expect([...nodes.values()]).toEqual([existing])
    expect([...edges.values()]).toEqual([existingEdge])
    expect(removeEdge).toHaveBeenCalledTimes(2)
    expect(removeNode).toHaveBeenCalledTimes(plan().clues.length + 3)
    expect(useBoardStore.getState().edges.map(edge => edge.id)).toEqual(['existing-edge'])
  })

  it('keeps the captured board when the user switches while saving', async () => {
    const gate = deferred()
    saveNode.mockImplementationOnce(async node => { nodes.set(node.id, copy(node)); await gate.promise })
    const pending = useBoardStore.getState().assembleInvestigation(plan(), { x: 0, y: 0 })
    await useBoardStore.getState().switchBoard('another-board')
    gate.resolve()
    const ids = await pending
    expect(saveNode.mock.calls.every(([node]) => node.boardId === 'main')).toBe(true)
    expect(saveEdge.mock.calls.every(([edge]) => edge.boardId === 'main')).toBe(true)
    expect(useBoardStore.getState().currentBoardId).toBe('another-board')
    expect(useBoardStore.getState().nodes).toEqual([])
    await useBoardStore.getState().switchBoard('main')
    expect(useBoardStore.getState().nodes.map(node => node.id)).toEqual(expect.arrayContaining(ids))
  })

  it('sizes long notes, groups categories, and avoids existing or concurrent zones', async () => {
    const gate = deferred()
    saveNode.mockImplementationOnce(async node => { nodes.set(node.id, copy(node)); await gate.promise })
    const first = useBoardStore.getState().assembleInvestigation(plan(), { x: 0, y: 0 })
    await useBoardStore.getState().assembleInvestigation({ ...plan(), questionKind: 'note' }, { x: 0, y: 0 })
    gate.resolve()
    await first
    const all = useBoardStore.getState().nodes
    const zones = all.filter(node => node.data.kind === 'zone')
    expect(zones).toHaveLength(2)
    const overlaps = (a: typeof all[number], b: typeof all[number]) => a.position.x < b.position.x + b.data.width! && a.position.x + a.data.width! > b.position.x && a.position.y < b.position.y + b.data.height! && a.position.y + a.data.height! > b.position.y
    expect(overlaps(zones[0], zones[1])).toBe(false)
    for (const zone of zones) {
      expect(overlaps(zone, all.find(node => node.id === 'existing')!)).toBe(false)
      const members = all.filter(node => node.data.parentZoneId === zone.id)
      expect(members).toHaveLength(plan().clues.length + 2)
      for (let i = 0; i < members.length; i++) {
        const node = members[i]
        expect(node.position.x).toBeGreaterThan(zone.position.x)
        expect(node.position.y).toBeGreaterThan(zone.position.y)
        expect(node.position.x + node.data.width!).toBeLessThan(zone.position.x + zone.data.width!)
        expect(node.position.y + node.data.height!).toBeLessThan(zone.position.y + zone.data.height!)
        for (const other of members.slice(i + 1)) expect(overlaps(node, other)).toBe(false)
      }
      const fact = members.find(node => node.data.investigationCategory === 'facts')!
      const person = members.find(node => node.data.investigationCategory === 'people')!
      const source = members.find(node => node.data.investigationCategory === 'sources')!
      const research = members.find(node => node.data.investigationCategory === 'research')!
      const action = members.find(node => node.data.researchAction)!
      expect(fact.data.height).toBeGreaterThan(research.data.height!)
      expect(fact.data.height).toBeLessThan(420)
      expect(fact.data.content).toBe(plan().clues.find(clue => clue.category === 'facts')!.content)
      expect(fact.position.x).toBe(person.position.x)
      expect(source.position.x).toBe(research.position.x)
      expect(source.position.x).toBeGreaterThan(person.position.x)
      expect(action.position.x).toBeGreaterThan(source.position.x)
    }
    expect(all.filter(node => node.data.kind === 'mystery')).toHaveLength(1)
  })

  it('persists action progress and retains the old value after a rejected save', async () => {
    await useBoardStore.getState().assembleInvestigation(plan(), { x: 0, y: 0 })
    const action = useBoardStore.getState().nodes.find(node => node.data.researchAction)!
    await useBoardStore.getState().setResearchActionDone(action.id, true)
    await useBoardStore.getState().load()
    expect(useBoardStore.getState().nodes.find(node => node.id === action.id)?.data).toMatchObject({ researchAction: true, actionDone: true, parentZoneId: action.data.parentZoneId, investigationClueId: 'action:birth' })
    saveNode.mockRejectedValueOnce(new Error('read-only database'))
    await expect(useBoardStore.getState().setResearchActionDone(action.id, false)).rejects.toThrow('read-only database')
    expect(useBoardStore.getState().nodes.find(node => node.id === action.id)?.data.actionDone).toBe(true)
    expect(nodes.get(action.id)?.data.actionDone).toBe(true)
    await useBoardStore.getState().setResearchActionDone(action.id, false)
    await useBoardStore.getState().load()
    expect(useBoardStore.getState().nodes.find(node => node.id === action.id)?.data.actionDone).toBe(false)
    expect(useBoardStore.getState().nodes.find(node => node.data.kind === 'zone')?.data.investigationColumns).toEqual(Object.values(plan().columnTitles))
  })
})
