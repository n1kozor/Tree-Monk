import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, HardDrive, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Along the bottom of the browser version: that the data is only here, and a copy for keeping. */
export function LocalBanner(): JSX.Element | null {
  const { t } = useTranslation()
  const [open, setOpen] = useState(true)
  if (!open) return null
  return (
    <aside
      data-testid="local-strip"
      className="flex shrink-0 items-center justify-center gap-2.5 border-t border-border/60 bg-card px-4 py-1 text-[13px]"
    >
      <HardDrive className="h-4 w-4 shrink-0 text-primary" />
      <span className="whitespace-nowrap font-medium">{t('webLocal.bannerLabel')}</span>
      <span className="truncate text-muted-foreground">{t('webLocal.bannerNote')}</span>
      <Button size="sm" variant="ghost" className="ml-1 shrink-0 text-primary" onClick={() => void window.api.backup.create()}>
        <Download />
        {t('webLocal.backup')}
      </Button>
      <Button
        size="icon"
        variant="ghost"
        className="h-8 w-8 shrink-0 text-muted-foreground"
        onClick={() => setOpen(false)}
        title={t('webLocal.hide')}
      >
        <X />
      </Button>
    </aside>
  )
}
