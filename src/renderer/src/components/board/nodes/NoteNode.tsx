import { memo, useEffect, useState } from 'react'
import { type NodeProps } from '@xyflow/react'
import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { StickyNote } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useBoardStore, type BoardNodeData } from '../useBoardStore'
import { rotationFor } from '../nodeUtil'
import { NodeHandles } from './NodeHandles'
import { ThreadPins } from './ThreadPins'

const SPRING = { type: 'spring', stiffness: 520, damping: 32 } as const

function NoteNodeImpl({ id, data, selected, dragging }: NodeProps): JSX.Element {
  const { t } = useTranslation()
  const d = data as BoardNodeData
  const update = useBoardStore((s) => s.updateNodeData)
  const persist = useBoardStore((s) => s.persistNode)
  const cork = useBoardStore((s) => s.boardMode === 'corkboard')
  const editReq = useBoardStore((s) => s.editingNodeId === id)
  const requestEdit = useBoardStore((s) => s.requestEdit)
  const setActionDone = useBoardStore((s) => s.setResearchActionDone)
  const [editing, setEditing] = useState(false)
  const [savingAction, setSavingAction] = useState(false)
  // Post-it tilt ONLY on the corkboard. The "Letisztult" (flat) board keeps notes
  // perfectly straight — a clean card, not a pinned paper scrap.
  const rotate = cork && !d.investigationCategory ? rotationFor(id) * 0.6 : 0
  const bg = d.color ?? '#fde68a'

  useEffect(() => {
    if (editReq) {
      setEditing(true)
      requestEdit(null)
    }
  }, [editReq, requestEdit])

  return (
    <div
      className="relative"
      style={{ width: d.width ?? 208, transform: rotate ? `rotate(${rotate}deg)` : undefined }}
    >
      <NodeHandles />
      {cork && <ThreadPins nodeId={id} />}
      <motion.div
        style={cork ? { backgroundColor: bg } : undefined}
        animate={{ scale: dragging ? 1.05 : 1 }}
        transition={SPRING}
        onDoubleClick={() => setEditing(true)}
        className={cn(
          'relative w-full',
          cork
            ? 'tm-postit paper-note text-zinc-900'
            : 'overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-md',
          selected && 'ring-2 ring-primary'
        )}
      >
        {/* Flat: a slim colour accent keeps the note's colour code without the paper. */}
        {!cork && <span className="absolute inset-y-0 left-0 w-1.5" style={{ backgroundColor: bg }} />}
        <div
          className={cn(
            'flex items-center gap-1.5 px-2 py-1 text-xs font-semibold',
            cork ? 'border-b border-black/10 text-zinc-700/80' : 'border-b border-border/60 pl-3.5 text-muted-foreground'
          )}
        >
          <StickyNote className="h-3.5 w-3.5 shrink-0" />
          <span data-testid="board-note-label" className="min-w-0 [overflow-wrap:anywhere]">{d.label || t('board.addNote')}</span>
        </div>
        {editing ? (
          <textarea
            autoFocus
            className={cn(
              'nodrag h-28 w-full resize-none bg-transparent p-2 text-sm outline-none',
              cork ? 'text-zinc-900 placeholder:text-zinc-500' : 'pl-3.5 text-foreground placeholder:text-muted-foreground'
            )}
            defaultValue={d.content ?? ''}
            placeholder={t('board.noteePlaceholder')}
            onBlur={(e) => {
              update(id, { content: e.target.value })
              persist(id)
              setEditing(false)
            }}
          />
        ) : (
          <p data-testid="board-note-content" tabIndex={d.investigationCategory ? 0 : undefined} className={cn('min-h-[5rem] whitespace-pre-wrap p-2 text-sm font-medium [overflow-wrap:anywhere]', !cork && 'pl-3.5', d.investigationCategory && 'nodrag nopan nowheel max-h-80 overflow-y-auto focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary')}>
            {d.content || <span className="opacity-50">{t('board.noteePlaceholder')}</span>}
          </p>
        )}
        {d.researchAction && (
          <label
            className={cn('nodrag nopan flex cursor-pointer items-center gap-2 border-t px-3 py-2 text-xs font-medium', cork ? 'border-black/10' : 'border-border')}
            onDoubleClick={event => event.stopPropagation()}
          >
            <input
              data-testid="board-research-action"
              type="checkbox"
              checked={d.actionDone === true}
              disabled={savingAction}
              aria-busy={savingAction}
              className="accent-teal-700"
              onChange={async event => {
                const done = event.currentTarget.checked
                setSavingAction(true)
                try { await setActionDone(id, done) }
                catch { toast.error(t('board.wizard.v2.actionSaveError')) }
                finally { setSavingAction(false) }
              }}
            />
            <span>{t(savingAction ? 'board.wizard.v2.actionSaving' : d.actionDone ? 'board.wizard.v2.actionComplete' : 'board.wizard.v2.actionPending')}</span>
          </label>
        )}
      </motion.div>
    </div>
  )
}

export const NoteNode = memo(NoteNodeImpl)
