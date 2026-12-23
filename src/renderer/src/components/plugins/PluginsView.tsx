import { useEffect, useState } from 'react'
import { ArrowRight, Plus, Puzzle, ShieldCheck, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { InstalledPlugin } from '@shared/types'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { EmptyState } from '@/components/common/EmptyState'
import { Page, PageBody, PageHeader } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { MoreMenu } from '@/components/ui/more-menu'
import { Notice } from '@/components/ui/notice'
import { Switch } from '@/components/ui/switch'
import { localizedPluginText } from '@/lib/plugins'
import { useAppStore } from '@/store/useAppStore'
import { PluginSummary } from './PluginSummary'

/** Every plugin there is: turn it on or off, open its pages, take it away. */
export function PluginsView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const version = useAppStore((s) => s.pluginsNonce)
  const changed = useAppStore((s) => s.bumpPlugins)
  const openPlugin = useAppStore((s) => s.openPlugin)
  const setInstalling = useAppStore((s) => s.setPluginInstallOpen)
  /** Not known yet: null. */
  const [plugins, setPlugins] = useState<InstalledPlugin[] | null>(null)
  const [removing, setRemoving] = useState<InstalledPlugin | null>(null)

  useEffect(() => {
    let wanted = true
    void window.api.plugins.list().then(
      (list) => wanted && setPlugins(list),
      () => wanted && setPlugins([])
    )
    return () => {
      wanted = false
    }
  }, [version])

  const add = (
    <Button onClick={() => setInstalling(true)} data-testid="plugins-view-install">
      <Plus />
      {t('plugins.menuAdd')}
    </Button>
  )
  return (
    <Page data-testid="plugins-view">
      <PageHeader view="plugins" subtitle={t('plugins.manageDesc')} actions={!!plugins?.length && add} />
      {plugins?.length === 0 ? (
        <EmptyState icon={Puzzle} title={t('plugins.none')} note={t('plugins.noneNote')}>
          {add}
        </EmptyState>
      ) : (
        <PageBody className="space-y-4">
          <Notice kind="info" icon={ShieldCheck}>
            {t('plugins.securityNote')}
          </Notice>
          <div className="grid items-start gap-4 xl:grid-cols-2">
            {plugins?.map((plugin) => (
              <Card key={plugin.id} className="p-4" data-testid={`plugin-card-${plugin.id}`}>
                <PluginSummary plugin={plugin}>
                  <Switch
                    checked={plugin.enabled}
                    aria-label={plugin.name}
                    onChange={(on) => void window.api.plugins.setEnabled(plugin.id, on).then(changed)}
                  />
                  <MoreMenu
                    className="-mr-1.5 -mt-1.5"
                    items={[
                      { icon: Trash2, label: t('plugins.remove'), danger: true, onClick: () => setRemoving(plugin) }
                    ]}
                  />
                </PluginSummary>
                {plugin.enabled && plugin.menu.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2 pl-[3.25rem]">
                    {plugin.menu.map((page) => (
                      <Button key={page.id} variant="outline" size="sm" onClick={() => openPlugin(plugin.id, page.id)}>
                        {localizedPluginText(page.title, i18n.language)}
                        <ArrowRight />
                      </Button>
                    ))}
                  </div>
                )}
              </Card>
            ))}
          </div>
        </PageBody>
      )}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={() => setRemoving(null)}
        title={t('plugins.remove')}
        confirmLabel={t('common.delete')}
        onConfirm={() => void window.api.plugins.remove(removing!.id).then(changed)}
      >
        {t('plugins.removeConfirm', { name: removing?.name })}
      </ConfirmDialog>
    </Page>
  )
}
