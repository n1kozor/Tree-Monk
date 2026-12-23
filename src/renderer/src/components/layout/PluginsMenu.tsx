import { useEffect, useState } from 'react'
import { Code2, Plus, Puzzle, SlidersHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { InstalledPlugin } from '@shared/types'
import { NavRow } from '@/components/layout/NavRow'
import { PluginIcon } from '@/components/plugins/PluginIcon'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { localizedPluginText } from '@/lib/plugins'
import { useAppStore } from '@/store/useAppStore'

/** The sidebar's entry for plugins: a menu with the pages they bring along. */
export function PluginsMenu({ collapsed }: { collapsed: boolean }): JSX.Element {
  const { t, i18n } = useTranslation()
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)
  const openPlugin = useAppStore((s) => s.openPlugin)
  const pluginsNonce = useAppStore((s) => s.pluginsNonce)
  const setPluginInstallOpen = useAppStore((s) => s.setPluginInstallOpen)
  const [plugins, setPlugins] = useState<InstalledPlugin[]>([])

  useEffect(() => {
    let stale = false
    void window.api.plugins
      ?.list()
      .then((list) => !stale && setPlugins(list.filter((p) => p.enabled)))
      .catch(() => !stale && setPlugins([]))
    return () => {
      stale = true
    }
  }, [pluginsNonce])

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <NavRow
          icon={Puzzle}
          label={t('plugins.title')}
          collapsed={collapsed}
          active={view === 'plugins' || view === 'plugin' || view === 'pluginGuide'}
          badge={plugins.length}
          data-testid="nav-plugins-flyout"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="end" className="w-64">
        <DropdownMenuItem onClick={() => setPluginInstallOpen(true)} data-testid="plugins-flyout-add">
          <Plus className="h-4 w-4 text-muted-foreground" />
          {t('plugins.menuAdd')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setView('plugins')} data-testid="plugins-flyout-manage">
          <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
          {t('plugins.menuManage')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setView('pluginGuide')} data-testid="plugins-flyout-guide">
          <Code2 className="h-4 w-4 text-muted-foreground" />
          {t('plugins.menuGuide')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {plugins.length === 0 && <DropdownMenuItem disabled>{t('plugins.flyoutEmpty')}</DropdownMenuItem>}
        {plugins.flatMap((p) =>
          p.menu.map((m) => (
            <DropdownMenuItem
              key={`${p.id}:${m.id}`}
              onClick={() => openPlugin(p.id, m.id)}
              data-testid={`nav-plugin-${p.id}-${m.id}`}
            >
              <PluginIcon pluginId={p.id} icon={p.icon} className="h-4 w-4" />
              <span className="truncate">{localizedPluginText(m.title, i18n.language)}</span>
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
