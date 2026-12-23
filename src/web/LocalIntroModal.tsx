import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, HardDrive, Monitor, TreePine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import sampleDbUrl from '../../resources/demo.sqlite?url'
import { replaceLocalDb } from './connection'

const POINTS = [
  { icon: HardDrive, text: 'webLocal.introPrivacy' },
  { icon: Download, text: 'webLocal.introBackup' },
  { icon: Monitor, text: 'webLocal.introDesktop' }
]

/**
 * The first visit to the browser version: that everything stays in this browser, what
 * follows from it, and a start with an empty tree or with the invented family.
 */
export function LocalIntroModal({ onDone }: { onDone: () => void }): JSX.Element {
  const { t } = useTranslation()
  const [loading, setLoading] = useState(false)

  const loadSample = async (): Promise<void> => {
    setLoading(true)
    try {
      const file = await fetch(sampleDbUrl)
      await replaceLocalDb(new Uint8Array(await file.arrayBuffer()))
      location.reload()
    } catch {
      setLoading(false)
    }
  }

  return (
    <Dialog open>
      <DialogContent hideClose className="max-w-xl">
        <DialogHeader icon={TreePine} title={t('webLocal.introTitle')} note={t('webLocal.introSubtitle')} />
        <p className="text-sm leading-6">{t('webLocal.introBody')}</p>
        <ul className="tm-card space-y-3 p-4">
          {POINTS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-3 text-[13px] leading-5">
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              {t(text)}
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" busy={loading} onClick={() => void loadSample()}>
            {t('webLocal.loadSample')}
          </Button>
          <Button onClick={onDone}>{t('webLocal.startEmpty')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
