import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Check,
  File,
  FileArchive,
  FileAudio,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Link2,
  Loader2,
  Pencil,
  Trash2,
  Users,
  type LucideIcon
} from 'lucide-react'
import type { DocumentRecord } from '@shared/types'
import { Card } from '@/components/ui/card'
import { useDateFormat } from '@/hooks/useDateFormat'
import { ext, fileCategory } from '@/lib/docCategory'
import { fileBadge } from '@/lib/documentFilter'
import { mediaThumb } from '@/lib/mediaUrl'
import { cn, sentenceCase } from '@/lib/utils'

/** What stands in for a file that has no picture. */
function glyphOf(doc: DocumentRecord): LucideIcon {
  const e = ext(doc.filePath)
  const mime = doc.mimeType ?? ''
  switch (fileCategory(doc)) {
    case 'link':
      return Link2
    case 'pdf':
      return FileText
    case 'doc':
      return ['xls', 'xlsx', 'csv', 'ods'].includes(e) ? FileSpreadsheet : FileText
    case 'media':
      return mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(e) ? FileAudio : FileVideo
    default:
      return ['zip', 'rar', '7z', 'gz', 'tar'].includes(e) ? FileArchive : File
  }
}

/** A document: its picture, or an icon for the kind of file, and what it is. */
export function DocumentThumb({
  doc,
  onClick,
  onDelete,
  deleteLabel,
  onRename,
  onManagePeople,
  attachedTo,
  chosen
}: {
  doc: DocumentRecord
  onClick?: () => void
  onDelete?: () => void
  /** What `onDelete` does, where it is not deleting. */
  deleteLabel?: string
  onRename?: () => void
  /** Opens the "who is this attached to?" manager. */
  onManagePeople?: () => void
  /** Names this document is attached to — when provided, shown as a caption. */
  attachedTo?: string[]
  /** Where some of the documents are to be picked: whether this is one of them. */
  chosen?: boolean
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const formatDate = useDateFormat()
  const [picture, setPicture] = useState<'loading' | 'shown' | 'none'>('loading')
  // Links are tried as pictures too: FamilySearch memories are mostly images behind
  // an address without an extension.
  const url =
    picture !== 'none' && (fileCategory(doc) === 'image' || /^https?:\/\//i.test(doc.filePath))
      ? mediaThumb(doc.id, 256)
      : null
  const Glyph = glyphOf(doc)
  const link = Glyph === Link2

  const tools = [
    { label: t('common.rename'), icon: Pencil, onUse: onRename },
    { label: t('attach.manageTitle'), icon: Users, onUse: onManagePeople },
    { label: deleteLabel ?? t('common.delete'), icon: Trash2, onUse: onDelete, danger: true }
  ]

  return (
    <Card className={cn('tm-card-link group relative overflow-hidden', chosen && 'border-primary ring-1 ring-primary')}>
      <button
        type="button"
        aria-pressed={chosen}
        onClick={onClick}
        className="block w-full rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="relative flex aspect-[4/3] items-center justify-center overflow-hidden border-b border-border/50 bg-secondary/40">
          {url ? (
            <>
              {/* Lazy and decoded aside: thousands of pictures must not all be asked for at once. */}
              <img
                src={url}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
                onLoad={() => setPicture('shown')}
                onError={() => setPicture('none')}
              />
              {picture === 'loading' && (
                <span className="absolute inset-0 grid place-items-center">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </span>
              )}
            </>
          ) : (
            <span className="flex flex-col items-center gap-2 text-muted-foreground">
              <Glyph className="h-9 w-9" strokeWidth={1.5} />
              <span className="text-[11px] font-semibold">{link ? t('documents.link') : fileBadge(doc)}</span>
            </span>
          )}
        </span>
        <span className="block space-y-0.5 px-3 py-2.5">
          <span className="block truncate text-[13px] font-medium" title={doc.title}>
            {doc.title || t('common.untitled')}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {[sentenceCase(t(`documents.kinds.${doc.kind}`), i18n.language), doc.date && formatDate(doc.date)]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {attachedTo && (
            <span
              className={cn('flex items-center gap-1.5 text-xs text-muted-foreground', !attachedTo.length && 'italic')}
              title={attachedTo.join(', ')}
            >
              <Users className="h-3 w-3 shrink-0" />
              <span className="truncate">{attachedTo.join(', ') || t('documents.unattached')}</span>
            </span>
          )}
        </span>
      </button>
      {chosen && (
        <span className="pointer-events-none absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-primary text-primary-foreground">
          <Check className="h-3.5 w-3.5" strokeWidth={3} />
        </span>
      )}
      <div className="absolute right-1.5 top-1.5 flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
        {tools.map(
          ({ label, icon: Icon, onUse, danger }) =>
            onUse && (
              <button
                key={label}
                type="button"
                title={label}
                onClick={onUse}
                className={cn(
                  'grid h-7 w-7 place-items-center rounded-lg bg-card/90 text-muted-foreground shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  danger ? 'hover:bg-destructive hover:text-destructive-foreground' : 'hover:bg-accent hover:text-foreground'
                )}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            )
        )}
      </div>
    </Card>
  )
}
