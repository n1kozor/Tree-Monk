import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookOpen, Copy, ExternalLink, Eye, EyeOff, Hash, KeyRound, Pencil, Plug, Power, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { ApiServerConfig, ApiServerStatus } from '@shared/types'
import { SettingRow, SettingsCard, SettingSwitch } from './SettingRow'

/**
 * The local API server, for scripts and plugins. Nothing of it is on by itself: it
 * listens to 127.0.0.1 only, every request needs the token below, and writing has a
 * switch of its own. The app serves its documentation at /docs.
 */
export function ApiServerSettings(): JSX.Element | null {
  const { t } = useTranslation()
  const [config, setConfig] = useState<ApiServerConfig | null>(null)
  const [status, setStatus] = useState<ApiServerStatus | null>(null)
  const [showToken, setShowToken] = useState(false)
  const [port, setPort] = useState('')

  const refresh = useCallback(async () => {
    const [current, state] = await Promise.all([window.api.apiServer.getConfig(), window.api.apiServer.status()])
    setConfig(current)
    setStatus(state)
    setPort(String(current.port))
  }, [])
  useEffect(() => {
    void refresh().catch(() => undefined)
  }, [refresh])

  if (!config) return null

  const change = async (part: Partial<Omit<ApiServerConfig, 'token'>>): Promise<void> => {
    setConfig({ ...config, ...part })
    try {
      await window.api.apiServer.setConfig(part)
      // The server restarts on its own time: its state is read a moment later.
      setTimeout(() => void refresh(), 300)
    } catch {
      setConfig(config)
      toast.error(t('settings.api.error'))
    }
  }
  const savePort = (): void => {
    const number = Number(port)
    if (number >= 1024 && number <= 65535) {
      if (number !== config.port) void change({ port: number })
    } else setPort(String(config.port))
  }
  const copyToken = (): void => {
    void navigator.clipboard.writeText(config.token).then(() => toast.success(t('settings.api.copied')))
  }
  const renewToken = async (): Promise<void> => {
    await window.api.apiServer.regenerateToken()
    toast.success(t('settings.api.regenerated'))
    await refresh()
  }
  const docs = `http://127.0.0.1:${config.port}/docs`

  return (
    <SettingsCard
      icon={Plug}
      title={t('settings.api.title')}
      aside={
        status?.running ? (
          <Badge tone="brand">{t('settings.api.running', { port: status.port })}</Badge>
        ) : status?.error ? (
          <Badge tone="danger">
            {t('settings.api.failed')}: {status.error}
          </Badge>
        ) : (
          <Badge>{t('settings.api.stopped')}</Badge>
        )
      }
    >
      <SettingSwitch
        icon={Power}
        title={t('settings.api.enable')}
        note={t('settings.api.enableDesc')}
        checked={config.enabled}
        onChange={(enabled) => void change({ enabled })}
      />
      {config.enabled && (
        <>
          <SettingSwitch
            icon={Pencil}
            title={t('settings.api.writes')}
            note={t('settings.api.writesDesc')}
            checked={config.allowWrites}
            onChange={(allowWrites) => void change({ allowWrites })}
          />
          <SettingRow icon={Hash} title={t('settings.api.port')}>
            <Input
              value={port}
              inputMode="numeric"
              aria-label={t('settings.api.port')}
              onChange={(e) => setPort(e.target.value.replace(/\D/g, ''))}
              onBlur={savePort}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              className="w-24 text-right tabular-nums"
            />
          </SettingRow>
          <SettingRow
            icon={KeyRound}
            title={t('settings.api.token')}
            note={
              <>
                {t('settings.api.tokenDesc')}
                <code className="mt-1.5 block break-all text-foreground">
                  {showToken ? config.token : '•'.repeat(24)}
                </code>
              </>
            }
          >
            <Button
              size="icon"
              variant="ghost"
              title={t(showToken ? 'settings.api.hide' : 'settings.api.show')}
              onClick={() => setShowToken(!showToken)}
            >
              {showToken ? <EyeOff /> : <Eye />}
            </Button>
            <Button size="icon" variant="ghost" title={t('settings.api.copy')} onClick={copyToken}>
              <Copy />
            </Button>
            <Button size="icon" variant="ghost" title={t('settings.api.regenerate')} onClick={() => void renewToken()}>
              <RefreshCw />
            </Button>
          </SettingRow>
          <SettingRow icon={BookOpen} title={t('settings.api.docs')} note={t('settings.api.docsDesc')}>
            <Button
              variant="outline"
              disabled={!status?.running}
              title={docs}
              onClick={() => void window.api.app.openExternal(docs)}
            >
              <ExternalLink />
              {t('common.open')}
            </Button>
          </SettingRow>
        </>
      )}
    </SettingsCard>
  )
}
