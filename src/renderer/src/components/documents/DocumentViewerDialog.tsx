import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, ExternalLink, ImageOff } from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog'
import { mediaUrl } from '@/lib/mediaUrl'
import type { DocumentRecord } from '@shared/types'
import { ImageViewer } from './ImageViewer'

/**
 * The full-screen, pageable document viewer modal. Steps through `list` (the
 * surrounding viewable documents) with on-screen arrows and the ←/→ keys, shows
 * the deep-zoom image, and falls back to "open in browser" when a remote link
 * turns out not to be an image. Shared by the Documents page and a person's
 * Sources tab so both behave identically.
 */
export function DocumentViewerDialog({
  list,
  active,
  onActiveChange
}: {
  list: DocumentRecord[]
  active: DocumentRecord | null
  onActiveChange: (d: DocumentRecord | null) => void
}): JSX.Element {
  const { t } = useTranslation()
  const [unreadable, setUnreadable] = useState(false)
  useEffect(() => setUnreadable(false), [active])

  const at = active ? list.findIndex((d) => d.id === active.id) : -1
  const turn = useCallback(
    (by: 1 | -1) => {
      const next = at >= 0 ? list[at + by] : undefined
      if (next) onActiveChange(next)
    },
    [at, list, onActiveChange]
  )

  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'ArrowLeft') turn(-1)
      else if (e.key === 'ArrowRight') turn(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, turn])

  const paged = list.length > 1 && at >= 0
  const arrow = (by: 1 | -1): JSX.Element => (
    <button
      type="button"
      onClick={() => turn(by)}
      disabled={!list[at + by]}
      title={t(by < 0 ? 'documents.prev' : 'documents.next')}
      className={`glass-strong absolute top-1/2 z-10 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full transition-colors enabled:hover:text-primary disabled:opacity-30 ${by < 0 ? 'left-2' : 'right-2'}`}
    >
      {by < 0 ? <ChevronLeft className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
    </button>
  )

  return (
    <Dialog open={!!active} onOpenChange={(open) => !open && onActiveChange(null)}>
      <DialogContent className="flex h-[85vh] max-w-5xl flex-col">
        <DialogHeader
          title={
            <span className="flex items-baseline gap-2.5">
              <span className="truncate">{active?.title || t('common.untitled')}</span>
              {paged && (
                <span className="shrink-0 text-[13px] font-normal tabular-nums text-muted-foreground">
                  {at + 1} / {list.length}
                </span>
              )}
            </span>
          }
        />
        <div className="relative flex min-h-0 flex-1">
          {active && !unreadable && (
            <ImageViewer
              src={mediaUrl(active.id)}
              alt={active.title}
              documentId={active.id}
              onError={() => setUnreadable(true)}
            />
          )}
          {active && unreadable && (
            <EmptyState icon={ImageOff} title={t('documents.notImage')}>
              {/^https?:\/\//i.test(active.filePath) && (
                <Button variant="outline" onClick={() => void window.api.app.openExternal(active.filePath)}>
                  <ExternalLink />
                  {t('documents.openInBrowser')}
                </Button>
              )}
            </EmptyState>
          )}
          {paged && arrow(-1)}
          {paged && arrow(1)}
        </div>
      </DialogContent>
    </Dialog>
  )
}
