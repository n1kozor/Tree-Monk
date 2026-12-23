import { memo } from 'react'
import type { NodeProps } from '@xyflow/react'
import { HelpCircle, User } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useBoardStore, type BoardNodeData } from '../useBoardStore'
import { BoardCard, CardInput, useEditing } from './BoardCard'

/** Somebody who is looked for: a silhouette with a question mark. */
function MysteryNodeImpl(node: NodeProps): JSX.Element {
  const { t } = useTranslation()
  const data = node.data as BoardNodeData
  const save = useBoardStore((s) => s.saveNodeData)
  const [editing, setEditing] = useEditing(node.id)
  return (
    <BoardCard
      node={node}
      width={data.width ?? 188}
      paper="tm-mystery"
      className="flex flex-col items-center gap-2 px-3 py-3.5 text-center"
      onOpen={() => setEditing(true)}
    >
      <span className="tm-mystery-avatar">
        <User className="h-9 w-9" />
        <HelpCircle className="tm-mystery-q" />
      </span>
      {editing ? (
        <CardInput
          autoFocus
          className="text-center"
          defaultValue={data.label ?? ''}
          placeholder={t('common.unknown')}
          onBlur={(e) => {
            save(node.id, { label: e.target.value.trim() })
            setEditing(false)
          }}
        />
      ) : (
        <p className="text-sm font-semibold [overflow-wrap:anywhere]">{data.label || t('common.unknown')}</p>
      )}
      {data.content && (
        <p
          data-testid="board-mystery-description"
          className="w-full whitespace-pre-wrap text-left text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]"
        >
          {data.content}
        </p>
      )}
    </BoardCard>
  )
}

export const MysteryNode = memo(MysteryNodeImpl)
