import { memo, useState } from 'react'
import { NodeResizer, type NodeProps } from '@xyflow/react'
import { ImageOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { mediaThumb } from '@/lib/mediaUrl'
import { cn } from '@/lib/utils'
import { useBoardStore, type BoardNodeData } from '../useBoardStore'
import { BoardCard, useCork } from './BoardCard'

/** A picture as evidence, as large as one wants it. */
function EvidenceNodeImpl(node: NodeProps): JSX.Element {
  const { t } = useTranslation()
  const data = node.data as BoardNodeData
  const cork = useCork()
  const update = useBoardStore((s) => s.updateNodeData)
  const persist = useBoardStore((s) => s.persistNode)
  const [broken, setBroken] = useState(false)
  // Large, but not the original: a board can be full of photos.
  const url = data.refId && !broken ? mediaThumb(data.refId, 1024) : null

  return (
    <BoardCard
      node={node}
      width={data.width ?? 220}
      paper="tm-evidence"
      title={t('board.openHint')}
      onOpen={() => data.refId && void window.api.documents.open(data.refId)}
      frame={
        <NodeResizer
          isVisible={node.selected}
          minWidth={120}
          maxWidth={680}
          keepAspectRatio
          lineClassName="!border-primary/70"
          handleClassName="!h-2.5 !w-2.5 !rounded-sm !border-2 !border-primary !bg-background"
          onResize={(_, { width }) => update(node.id, { width: Math.round(width) })}
          onResizeEnd={() => persist(node.id)}
        />
      }
    >
      <div className={cork ? 'tm-evidence-frame' : 'bg-secondary/50'}>
        {url ? (
          <img
            src={url}
            alt={data.label ?? ''}
            className={cn(
              'block w-full select-none',
              data.investigationClueId ? 'max-h-[300px] object-contain' : 'object-cover'
            )}
            draggable={false}
            onError={() => setBroken(true)}
          />
        ) : (
          <div className="grid h-32 w-full place-items-center text-muted-foreground">
            <ImageOff className="h-7 w-7" />
          </div>
        )}
      </div>
      {data.label && (
        <p className={cork ? 'tm-evidence-caption' : 'truncate border-t border-border/60 px-2.5 py-1.5 text-xs font-medium'}>
          {data.label}
        </p>
      )}
    </BoardCard>
  )
}

export const EvidenceNode = memo(EvidenceNodeImpl)
