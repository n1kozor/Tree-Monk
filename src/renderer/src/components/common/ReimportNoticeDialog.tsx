import { useTranslation } from 'react-i18next'
import { TreeDeciduous } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { markFsArrivedNoticeSeen } from '@/lib/fsMode'

/**
 * Shown once: FamilySearch has arrived, but it needs a family tree of its own, because
 * one made by hand or from a GEDCOM file cannot be switched over. It only tells; the
 * open tree is not touched.
 */
export function ReimportNoticeDialog({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}): JSX.Element {
  const { t } = useTranslation()
  const close = (): void => {
    markFsArrivedNoticeSeen()
    onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent>
        <DialogHeader icon={TreeDeciduous} title={t('reimport.title')} />
        <div className="space-y-3 text-sm leading-6">
          <p>{t('reimport.intro')}</p>
          <p>{t('reimport.howTo')}</p>
          <p className="text-muted-foreground">{t('reimport.keepSafe')}</p>
        </div>
        <DialogFooter>
          <Button onClick={close}>{t('reimport.ok')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
