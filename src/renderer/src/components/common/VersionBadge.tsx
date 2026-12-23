import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CircleArrowUp, Loader2 } from 'lucide-react'
import { UpdateDialog } from '@/components/common/UpdateDialog'
import { Badge } from '@/components/ui/badge'
import { useUpdateCheck } from '@/hooks/useUpdateCheck'

/**
 * The running version; pressing it looks for a newer one. Once there is one it
 * turns into an amber button that opens the release notes and the download.
 * In the collapsed sidebar only that button is shown.
 */
export function VersionBadge({ collapsed = false }: { collapsed?: boolean }): JSX.Element | null {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { version, info, checking, checkNow } = useUpdateCheck(() => setOpen(true))

  if (info?.hasUpdate && !info.store) {
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          title={t('update.available', { version: info.latest })}
          className="flex rounded-md transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Badge tone="time" icon={CircleArrowUp} className="h-5">
            {!collapsed && info.latest}
          </Badge>
        </button>
        <UpdateDialog info={info} open={open} onOpenChange={setOpen} />
      </>
    )
  }
  if (collapsed || !version) return null
  if (info?.store) return <p className="text-xs leading-4 text-muted-foreground">{version}</p>
  return (
    <button
      type="button"
      onClick={checkNow}
      title={t('update.checkNow')}
      className="flex items-center gap-1 text-xs leading-4 text-muted-foreground transition-colors hover:text-foreground"
    >
      {version}
      {checking && <Loader2 className="h-3 w-3 animate-spin" />}
    </button>
  )
}
