import { useTranslation } from 'react-i18next'
import { CloudOff, LogIn } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { useFsAccount } from '@/hooks/useFsAccount'

/**
 * The FamilySearch sign-in lasts a day; without it neither the import nor the refresh
 * works. Opens at start in a FamilySearch tree, and from the badge in the top bar,
 * which stays there for whoever signs in later.
 */
export function FsSessionDialog({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}): JSX.Element {
  const { t } = useTranslation()
  const { busy, signIn } = useFsAccount()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader
          icon={CloudOff}
          tone="time"
          title={t('fs.sessionModalTitle')}
          note={t('fs.sessionModalBody')}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('common.notNow')}
          </Button>
          <Button onClick={() => void signIn().then((ok) => ok && onOpenChange(false))} busy={busy}>
            <LogIn />
            {t('fs.signInNow')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
