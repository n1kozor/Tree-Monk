import { useState, type CSSProperties } from 'react'
import { Heart, MessageCircle, PanelLeftClose, PanelLeftOpen, Settings } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AppIcon } from '@/components/common/AppIcon'
import { SupportDialog } from '@/components/common/SupportDialog'
import { VersionBadge } from '@/components/common/VersionBadge'
import { NavRow } from '@/components/layout/NavRow'
import { PluginsMenu } from '@/components/layout/PluginsMenu'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useIssueCount } from '@/store/useIssues'
import { isWeb } from '@/lib/demo'
import { writeToDeveloper } from '@/lib/feedback'
import { cn } from '@/lib/utils'
import { NAV_GROUPS, NAV_VIEWS, VIEW_META } from '@/lib/viewMeta'
import { useAppStore } from '@/store/useAppStore'
import { useSettings } from '@/store/useSettings'

/** The rows share what everything else leaves them, so that all of them can be seen in a low
 *  window and with large type; four more stand below the pages. */
const rowHeight = (others: string): string =>
  `clamp(19px, calc((100dvh - (${others})) / ${NAV_VIEWS.length + 4} - var(--nav-gap)), 36px)`
const OPEN = rowHeight(`5.125rem + 1px + ${NAV_GROUPS.length} * var(--nav-head)`)
const FOLDED = rowHeight(`7.5rem + ${NAV_GROUPS.length} * (0.75rem + 1px)`)

/** The pages of the program, and what belongs to the program itself below them.
 *  Tools that work on every page are in the top bar. */
export function Sidebar(): JSX.Element {
  const { t } = useTranslation()
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)
  const collapsed = useSettings((s) => s.sidebarCollapsed)
  const setCollapsed = useSettings((s) => s.setSidebarCollapsed)
  const issues = useIssueCount()
  const [supportOpen, setSupportOpen] = useState(false)

  const fold = t(collapsed ? 'nav.expand' : 'nav.fold')
  const column = cn('flex shrink-0 flex-col gap-[--nav-gap]', collapsed ? 'items-center' : 'w-full')
  return (
    <TooltipProvider delayDuration={200}>
      <aside
        data-testid="sidebar"
        style={{ '--nav-row': collapsed ? FOLDED : OPEN } as CSSProperties}
        className={cn(
          'glass-edge flex h-full shrink-0 flex-col overflow-hidden border-r border-border/50 px-2.5 pb-2.5 transition-[width] duration-200',
          collapsed ? 'w-16 items-center' : 'w-56'
        )}
      >
        <div className={cn('flex shrink-0 items-center', collapsed ? 'flex-col gap-1 pt-2.5' : 'h-14 gap-2.5 pl-1')}>
          <AppIcon className="h-9 w-9 shrink-0" />
          <div className={cn('min-w-0', collapsed ? 'order-last' : 'flex-1')}>
            {!collapsed && <p className="truncate text-[15px] font-semibold leading-5">{t('app.name')}</p>}
            <VersionBadge collapsed={collapsed} />
          </div>
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            title={fold}
            aria-label={fold}
            data-testid="toggle-sidebar"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <nav aria-label={t('nav.menu')} className="min-h-0 flex-1 overflow-y-auto pb-2 [scrollbar-width:none]">
          {NAV_GROUPS.map(({ labelKey, views }, i) => (
            <div key={labelKey} role="group" aria-label={t(labelKey)} className={column}>
              {collapsed ? (
                i > 0 && <span className="my-1.5 h-px w-6 bg-border" />
              ) : (
                <p aria-hidden className="tm-nav-heading truncate">
                  {t(labelKey)}
                </p>
              )}
              {views.map((v) => (
                <NavRow
                  key={v}
                  icon={VIEW_META[v].icon}
                  label={t(VIEW_META[v].labelKey)}
                  collapsed={collapsed}
                  active={view === v}
                  onClick={() => setView(v)}
                  badge={v === 'issues' ? issues : 0}
                  badgeClassName="bg-destructive/[0.12] text-destructive"
                  data-testid={`nav-${v}`}
                />
              ))}
            </div>
          ))}
        </nav>

        <div className={cn(column, 'border-t border-border/60 pt-2')}>
          {/* A plugin talks to the local API, which a browser cannot offer. */}
          {!isWeb() && <PluginsMenu collapsed={collapsed} />}
          <NavRow
            icon={Settings}
            label={t('nav.settings')}
            collapsed={collapsed}
            active={view === 'settings'}
            onClick={() => setView('settings')}
            data-testid="nav-settings"
          />
          <NavRow
            icon={MessageCircle}
            label={t('feedback.report')}
            collapsed={collapsed}
            onClick={() => writeToDeveloper(t)}
            data-testid="open-feedback"
          />
          <NavRow
            icon={Heart}
            iconClassName="fill-current text-rose-500"
            label={t('support.button')}
            collapsed={collapsed}
            onClick={() => setSupportOpen(true)}
            data-testid="open-support"
          />
        </div>
      </aside>
      <SupportDialog open={supportOpen} onOpenChange={setSupportOpen} />
    </TooltipProvider>
  )
}
