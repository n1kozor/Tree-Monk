import { useEffect, useState } from 'react'
import { Puzzle, RotateCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { InstalledPlugin, PluginPanelInfo } from '@shared/types'
import { EmptyState } from '@/components/common/EmptyState'
import { Page, PageHeader } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { localizedPluginText } from '@/lib/plugins'
import { useAppStore } from '@/store/useAppStore'
import { useTheme } from '@/store/useTheme'
import { PluginIcon } from './PluginIcon'

/**
 * One page of a plugin, in a sandboxed frame. It gets no Node and no Electron, and the
 * tmplugin:// CSP lets it reach nothing but 127.0.0.1: it can only talk to the local
 * API, with a token of its own. That is handed over in the URL's hash, which is never
 * part of a request.
 */
export function PluginHost(): JSX.Element {
  const { t, i18n } = useTranslation()
  const theme = useTheme((s) => s.theme)
  const active = useAppStore((s) => s.activePlugin)
  const [plugin, setPlugin] = useState<InstalledPlugin | null>(null)
  /** Not known yet: undefined. */
  const [panel, setPanel] = useState<PluginPanelInfo | null>()
  const [loads, setLoads] = useState(0)

  useEffect(() => {
    if (!active) return
    let wanted = true
    setPanel(undefined)
    void Promise.all([window.api.plugins.panel(active.pluginId, active.menuId), window.api.plugins.list()]).then(
      ([found, plugins]) => {
        if (!wanted) return
        setPlugin(plugins.find((p) => p.id === active.pluginId) ?? null)
        setPanel(found)
      },
      () => wanted && setPanel(null)
    )
    return () => {
      wanted = false
    }
  }, [active, loads])

  // The page starts anew when the language or the theme changes: it keeps nothing.
  const src =
    panel &&
    `${panel.url}#${new URLSearchParams({ token: panel.token, api: panel.apiBase, lang: i18n.language.slice(0, 2), theme })}`
  const page = plugin?.menu.find((m) => m.id === active?.menuId)
  return (
    <Page data-testid="plugin-host">
      <PageHeader
        view="plugin"
        iconNode={plugin && <PluginIcon pluginId={plugin.id} icon={plugin.icon} className="h-[18px] w-[18px]" />}
        title={plugin?.name}
        subtitle={[localizedPluginText(page?.title, i18n.language), t('plugins.sandboxBadge')].filter(Boolean).join(' · ')}
        actions={
          <Button variant="outline" size="icon" title={t('plugins.reload')} onClick={() => setLoads(loads + 1)}>
            <RotateCw />
          </Button>
        }
      />
      {src && (
        <iframe
          key={`${src}|${loads}`}
          src={src}
          sandbox="allow-scripts allow-forms"
          className="w-full flex-1 border-0 bg-transparent"
          data-testid="plugin-frame"
        />
      )}
      {panel === null && <EmptyState icon={Puzzle} title={t('plugins.panelUnavailable')} />}
    </Page>
  )
}
