import { useTranslation } from 'react-i18next'
import { Sprout } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog'
import { markStartChoiceSeen, setFsMode } from '@/lib/fsMode'
import { ModeChooser } from './ModeChooser'

/** How an empty family tree begins. It has to be answered, so nothing closes it. */
export function StartModeDialog({
  open,
  onOpenChange,
  onChooseFs
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onChooseFs: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const done = (fs: boolean): void => {
    markStartChoiceSeen()
    setFsMode(fs)
    onOpenChange(false)
    if (fs) onChooseFs()
  }
  return (
    <Dialog open={open}>
      <DialogContent hideClose className="max-w-xl">
        <DialogHeader icon={Sprout} title={t('start.title')} note={t('start.intro')} />
        <ModeChooser onDone={done} />
      </DialogContent>
    </Dialog>
  )
}
