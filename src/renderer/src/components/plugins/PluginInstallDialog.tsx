import { useState } from 'react'
import { FileArchive, Languages, Palette, Puzzle, ShieldCheck, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { InstalledPlugin } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/notice'
import { useAppStore } from '@/store/useAppStore'
import { PluginSummary } from './PluginSummary'

const TO_KNOW: readonly [LucideIcon, string][] = [
  [ShieldCheck, 'reqSandbox'],
  [FileArchive, 'reqZip'],
  [Languages, 'reqLangs'],
  [Palette, 'reqTheme']
]

/** What was wrong, without the words the way from the main process puts before it. */
const reasonOf = (e: unknown): string =>
  (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '')

function InstallPlugin({ onClose }: { onClose: () => void }): JSX.Element {
  const { t } = useTranslation()
  const changed = useAppStore((s) => s.bumpPlugins)
  const [installed, setInstalled] = useState<InstalledPlugin | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const choose = async (): Promise<void> => {
    setBusy(true)
    setError('')
    try {
      const plugin = await window.api.plugins.install()
      setInstalled(plugin)
      if (plugin) changed()
    } catch (e) {
      setError(reasonOf(e))
    } finally {
      setBusy(false)
    }
  }
  const turnOn = async ({ id, name }: InstalledPlugin): Promise<void> => {
    await window.api.plugins.setEnabled(id, true)
    changed()
    toast.success(t('plugins.wizard.enabled', { name }))
    onClose()
  }

  if (installed)
    return (
      <>
        <DialogHeader icon={Puzzle} title={t('plugins.wizard.successTitle')} note={t('plugins.wizard.successBody')} />
        <PluginSummary plugin={installed} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('plugins.wizard.later')}
          </Button>
          <Button onClick={() => void turnOn(installed)} data-testid="plugin-wizard-enable">
            {t('plugins.wizard.enableNow')}
          </Button>
        </DialogFooter>
      </>
    )
  return (
    <>
      <DialogHeader icon={Puzzle} title={t('plugins.menuAdd')} note={t('plugins.wizard.step2Intro')} />
      <ul className="space-y-3 text-[13px] leading-5">
        {TO_KNOW.map(([Icon, text]) => (
          <li key={text} className="flex gap-3">
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            {t(`plugins.wizard.${text}`)}
          </li>
        ))}
      </ul>
      {error && (
        <Notice kind="error">
          <p className="font-semibold">{t('plugins.wizard.errorTitle')}</p>
          {/* Whoever wrote the plugin needs it word for word. */}
          <p className="break-words font-mono text-xs leading-5" data-testid="plugin-wizard-error">
            {error}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{t('plugins.wizard.errorHint')}</p>
        </Notice>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button onClick={() => void choose()} busy={busy} data-testid="plugin-wizard-pick">
          <FileArchive />
          {t('plugins.wizard.pick')}
        </Button>
      </DialogFooter>
    </>
  )
}

/** Adds a plugin; it stays off until what it may do has been agreed to. */
export function PluginInstallDialog(): JSX.Element {
  const open = useAppStore((s) => s.pluginInstallOpen)
  const setOpen = useAppStore((s) => s.setPluginInstallOpen)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-xl" data-testid="plugin-install-dialog">
        <InstallPlugin onClose={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}
