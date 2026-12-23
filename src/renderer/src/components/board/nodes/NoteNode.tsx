import { memo, useState } from 'react'
import type { NodeProps } from '@xyflow/react'
import { StickyNote } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useBoardStore, type BoardNodeData } from '../useBoardStore'
import { BoardCard, useCork, useEditing } from './BoardCard'

/** A note; one from the wizard can also be a step of the search, to be ticked off. */
function NoteNodeImpl(node: NodeProps): JSX.Element {
  const { t } = useTranslation()
  const data = node.data as BoardNodeData
  const cork = useCork()
  const save = useBoardStore((s) => s.saveNodeData)
  const setActionDone = useBoardStore((s) => s.setResearchActionDone)
  const [editing, setEditing] = useEditing(node.id)
  const [saving, setSaving] = useState(false)
  const color = data.color ?? '#fde68a'

  const tick = async (done: boolean): Promise<void> => {
    setSaving(true)
    try {
      await setActionDone(node.id, done)
    } catch {
      toast.error(t('board.wizard.v2.actionSaveError'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <BoardCard
      node={node}
      width={data.width ?? 208}
      tilt={0.6}
      paper="tm-postit paper-note"
      style={{ backgroundColor: cork ? color : `color-mix(in srgb, ${color} 22%, hsl(var(--card)))` }}
      onOpen={() => setEditing(true)}
    >
      <div className="flex items-center gap-1.5 border-b border-foreground/10 px-2.5 py-1 text-xs font-semibold text-muted-foreground">
        <StickyNote className="h-3.5 w-3.5 shrink-0" />
        <span data-testid="board-note-label" className="min-w-0 [overflow-wrap:anywhere]">
          {data.label || t('board.addNote')}
        </span>
      </div>
      {editing ? (
        <textarea
          autoFocus
          className="nodrag h-28 w-full resize-none bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground"
          defaultValue={data.content ?? ''}
          placeholder={t('board.noteePlaceholder')}
          onBlur={(e) => {
            save(node.id, { content: e.target.value })
            setEditing(false)
          }}
        />
      ) : (
        <p
          data-testid="board-note-content"
          tabIndex={data.investigationCategory ? 0 : undefined}
          className={cn(
            'min-h-20 whitespace-pre-wrap px-2.5 py-2 text-sm font-medium [overflow-wrap:anywhere]',
            data.investigationCategory &&
              'nodrag nopan nowheel max-h-80 overflow-y-auto focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary'
          )}
        >
          {data.content || <span className="text-muted-foreground">{t('board.noteePlaceholder')}</span>}
        </p>
      )}
      {data.researchAction && (
        <label
          className="nodrag nopan flex cursor-pointer items-center gap-2 border-t border-foreground/10 px-3 py-2 text-xs font-medium"
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <input
            data-testid="board-research-action"
            type="checkbox"
            checked={data.actionDone === true}
            disabled={saving}
            aria-busy={saving}
            className="accent-primary"
            onChange={(e) => void tick(e.target.checked)}
          />
          {t(`board.wizard.v2.${saving ? 'actionSaving' : data.actionDone ? 'actionComplete' : 'actionPending'}`)}
        </label>
      )}
    </BoardCard>
  )
}

export const NoteNode = memo(NoteNodeImpl)
