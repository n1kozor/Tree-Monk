import type { Person } from '@shared/types'
import { useBoardStore } from '@/components/board/useBoardStore'
import { fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

export interface Pin {
  boardId: string
  nodeId: string
}

/** Where somebody is pinned up; the first of the boards that have them. */
export async function findPin(personId: string): Promise<Pin | null> {
  for (const { id: boardId } of await window.api.boards.list()) {
    const { nodes } = await window.api.board.get(boardId)
    const node = nodes.find((n) => n.kind === 'person' && n.refId === personId)
    if (node) return { boardId, nodeId: node.id }
  }
  return null
}

/** Goes to the board, with the card in the middle. */
export function showPin({ boardId, nodeId }: Pin): void {
  const { loaded, prepareFocus, load } = useBoardStore.getState()
  prepareFocus(boardId, nodeId)
  // A board that was never opened reads itself.
  if (loaded) void load()
  useAppStore.getState().setView('board')
}

/** Pins somebody up on the board that was open last. */
export async function pinUp(person: Person): Promise<Pin> {
  const { currentBoardId: boardId, loaded, load } = useBoardStore.getState()
  const nodeId = `person_${crypto.randomUUID()}`
  await window.api.board.saveNode({
    id: nodeId,
    boardId,
    kind: 'person',
    refId: person.id,
    label: fullName(person) || '—',
    content: null,
    // Not one exactly over the other when several are pinned up in a row.
    posX: 140 + Math.random() * 260,
    posY: 120 + Math.random() * 200,
    width: null,
    height: null,
    data: {}
  })
  if (loaded) await load()
  return { boardId, nodeId }
}
