import { memo } from 'react'
import type { NodeProps } from '@xyflow/react'
import { File, FileArchive, FileAudio, FileSpreadsheet, FileText, FileVideo, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { BoardNodeData } from '../useBoardStore'
import { BoardCard } from './BoardCard'
import { EvidenceNode } from './EvidenceNode'

/** By the end of the file name. */
const LOOKS: { ends: string[]; icon: LucideIcon; color: string }[] = [
  { ends: ['pdf'], icon: FileText, color: '#ef4444' },
  { ends: ['doc', 'docx', 'rtf', 'odt'], icon: FileText, color: '#3b82f6' },
  { ends: ['xls', 'xlsx', 'csv', 'ods'], icon: FileSpreadsheet, color: '#16a34a' },
  { ends: ['ppt', 'pptx'], icon: FileText, color: '#f97316' },
  { ends: ['zip', 'rar', '7z', 'tar', 'gz'], icon: FileArchive, color: '#ca8a04' },
  { ends: ['txt', 'md'], icon: FileText, color: '#64748b' }
]

function lookOf(ext: string, mime: string): { icon: LucideIcon; color: string } {
  if (mime.startsWith('audio/')) return { icon: FileAudio, color: '#a855f7' }
  if (mime.startsWith('video/')) return { icon: FileVideo, color: '#ec4899' }
  return LOOKS.find((look) => look.ends.includes(ext)) ?? { icon: File, color: '#64748b' }
}

/** A file; one with a picture in it is shown as evidence. */
function DocumentNodeImpl(node: NodeProps): JSX.Element {
  const { t } = useTranslation()
  const data = node.data as BoardNodeData
  if (data.mime?.startsWith('image/')) return <EvidenceNode {...node} />
  const ext = (data.ext ?? '').toLowerCase()
  const { icon: Icon, color } = lookOf(ext, data.mime ?? '')
  return (
    <BoardCard
      node={node}
      width={data.width ?? 176}
      className="flex flex-col items-center gap-2 px-3 py-4"
      title={t('board.openHint')}
      onOpen={() => data.refId && void window.api.documents.open(data.refId)}
    >
      <span className="relative grid h-16 w-14 place-items-center">
        {/* A sheet of paper with a folded corner. */}
        <span
          className="absolute inset-0 rounded-md bg-white"
          style={{ clipPath: 'polygon(0 0, 72% 0, 100% 22%, 100% 100%, 0 100%)' }}
        />
        <Icon className="relative h-7 w-7" style={{ color }} strokeWidth={1.75} />
      </span>
      {ext && (
        <span className="rounded px-1.5 py-0.5 text-[11px] font-bold text-white" style={{ background: color }}>
          {ext.toUpperCase()}
        </span>
      )}
      <span className="w-full truncate text-center text-xs font-medium" title={data.label ?? undefined}>
        {data.label || t('common.untitled')}
      </span>
    </BoardCard>
  )
}

export const DocumentNode = memo(DocumentNodeImpl)
