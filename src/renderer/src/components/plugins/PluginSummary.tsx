import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { InstalledPlugin, PluginScope } from '@shared/types'
import { Badge } from '@/components/ui/badge'
import { IconTile, type Tone } from '@/components/ui/icon-tile'
import { localizedPluginText } from '@/lib/plugins'
import { PluginIcon } from './PluginIcon'

const TONE: Record<PluginScope, Tone> = { read: 'brand', write: 'time', documents: 'line' }

/** What a plugin is, and what it may do with the tree once it is turned on. */
export function PluginSummary({
  plugin,
  children
}: {
  plugin: InstalledPlugin
  /** On the right. */
  children?: ReactNode
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const { id, name, version, author, icon, description, permissions } = plugin
  return (
    <div className="flex items-start gap-3">
      <IconTile size="lg">
        <PluginIcon pluginId={id} icon={icon} className="h-5 w-5" />
      </IconTile>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-5">
          {name}
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            {[`v${version}`, author].filter(Boolean).join(' · ')}
          </span>
        </p>
        <p className="text-[13px] leading-5 text-muted-foreground">
          {localizedPluginText(description, i18n.language)}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {permissions.map((scope) => (
            <Badge key={scope} tone={TONE[scope]}>
              {t(`plugins.scope.${scope}`)}
            </Badge>
          ))}
          {!permissions.length && <Badge>{t('plugins.scope.none')}</Badge>}
        </div>
      </div>
      {children}
    </div>
  )
}
