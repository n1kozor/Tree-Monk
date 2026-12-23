import { useEffect, useState } from 'react'
import { CircleHelp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { HelpDialog, type HelpTopic } from '@/components/common/HelpDialog'
import { Button } from '@/components/ui/button'
import { FadeOut } from '@/components/ui/dialog'
import { useAppStore } from '@/store/useAppStore'

/** Opens the help at what is being looked at; F1 does the same. */
export function HelpButton(): JSX.Element {
  const { t } = useTranslation()
  const about = useAppStore((s): HelpTopic => {
    if (s.activeTabId || s.selectedPersonId) return 'person'
    return s.view === 'plugin' || s.view === 'pluginGuide' ? 'plugins' : s.view
  })
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'F1') return
      e.preventDefault()
      setOpen((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <Button
        variant="ghost"
        size="tool"
        title={`${t('nav.help')} (F1)`}
        aria-label={t('nav.help')}
        onClick={() => setOpen(true)}
        data-testid="open-help"
      >
        <CircleHelp />
      </Button>
      <FadeOut>{open && <HelpDialog about={about} onClose={() => setOpen(false)} />}</FadeOut>
    </>
  )
}
