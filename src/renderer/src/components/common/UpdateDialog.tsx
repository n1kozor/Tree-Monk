import { useState } from 'react'
import { CircleArrowUp, Download, ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { UpdateInfo } from '@shared/types'
import { Markdown } from '@/components/common/Markdown'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { useDateFormat } from '@/hooks/useDateFormat'
import { localizeReleaseNotes } from '@/lib/releaseNotes'

/** What the newer version brings, and the way to get it. */
export function UpdateDialog({
  info,
  open,
  onOpenChange
}: {
  info: UpdateInfo
  open: boolean
  onOpenChange: (open: boolean) => void
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const formatDate = useDateFormat()
  const [busy, setBusy] = useState(false)
  const { current, latest, publishedAt, url } = info
  const notes = localizeReleaseNotes(info.notes, i18n.language)

  const download = async (): Promise<void> => {
    setBusy(true)
    try {
      await window.api.updates.download()
      toast.success(t('update.downloadStarted'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-w-xl flex-col">
        <DialogHeader
          icon={CircleArrowUp}
          title={t('update.dialogTitle')}
          note={[
            `${current} → ${latest}`,
            publishedAt && t('update.publishedOn', { date: formatDate(publishedAt.slice(0, 10)) })
          ]
            .filter(Boolean)
            .join(' · ')}
        />
        {notes && (
          <div className="max-h-[26rem] min-h-0 overflow-y-auto rounded-2xl bg-foreground/[0.04] px-5 py-4 text-[13px] leading-5">
            <Markdown>{notes}</Markdown>
          </div>
        )}
        <p className="text-xs leading-4 text-muted-foreground">{t('update.installHint')}</p>
        <DialogFooter>
          {url && (
            <Button variant="ghost" className="mr-auto" onClick={() => void window.api.app.openExternal(url)}>
              <ExternalLink />
              {t('update.viewOnGithub')}
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.notNow')}
          </Button>
          <Button onClick={() => void download()} busy={busy}>
            <Download />
            {t('update.download')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
