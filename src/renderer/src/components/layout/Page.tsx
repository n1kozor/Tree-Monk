import type { HTMLAttributes, ReactNode } from 'react'
import { Search, X, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { VIEW_META } from '@/lib/viewMeta'
import type { View } from '@/store/useAppStore'

/*
 * The page skeleton every view shares, so moving between pages never shifts
 * the ground under the user:
 *
 *   <Page>
 *     <PageHeader view="people" subtitle=… meta=… actions=… />   fixed
 *     <PageToolbar>search · filters</PageToolbar>                 fixed, optional
 *     …the page's own body (scrolls on its own)…
 *   </Page>
 *
 * The header shows the same icon and name as the sidebar (VIEW_META), in the
 * same place and size on every page. Full-canvas pages (tree, map, board) keep
 * the whole surface for drawing and float their controls instead.
 */

/** Outer frame of a page: a column that fills the view and never scrolls itself. */
export function Page({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>): JSX.Element {
  return (
    <div className={cn('flex h-full min-h-0 w-full flex-col overflow-hidden', className)} {...rest}>
      {children}
    </div>
  )
}

interface PageHeaderProps {
  /** Takes the icon and the name from the sidebar's entry for this page. */
  view?: View
  /** Overrides (pages outside the sidebar, e.g. a plugin). */
  icon?: LucideIcon
  iconNode?: ReactNode
  title?: ReactNode
  subtitle?: ReactNode
  /** Small facts next to the title (counts, version). Use <PageMeta>. */
  meta?: ReactNode
  /** Buttons and pickers on the right. */
  actions?: ReactNode
  /** Extra rows inside the header (rarely needed — prefer <PageToolbar>). */
  children?: ReactNode
  className?: string
}

export function PageHeader({
  view,
  icon,
  iconNode,
  title,
  subtitle,
  meta,
  actions,
  children,
  className
}: PageHeaderProps): JSX.Element {
  const { t } = useTranslation()
  const metaOf = view ? VIEW_META[view] : undefined
  const Icon = icon ?? metaOf?.icon
  const heading = title ?? (metaOf ? t(metaOf.labelKey) : null)

  return (
    <header
      data-page-header=""
      className={cn('shrink-0 border-b border-border/40 bg-background/40 px-6 py-3', className)}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            {iconNode ?? (Icon ? <Icon className="h-[18px] w-[18px]" /> : null)}
          </span>
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-lg font-semibold leading-tight">{heading}</h1>
              {meta}
            </div>
            {subtitle && <p className="truncate text-xs leading-snug text-muted-foreground">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div>}
      </div>
      {children}
    </header>
  )
}

/** A quiet pill next to a page title: "120 people", "3 open", "v2.0.0". */
export function PageMeta({ children, className }: { children: ReactNode; className?: string }): JSX.Element {
  return (
    <span
      className={cn(
        'shrink-0 rounded-full bg-secondary/70 px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground',
        className
      )}
    >
      {children}
    </span>
  )
}

/** The row under the header for search and filters. */
export function PageToolbar({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>): JSX.Element {
  return (
    <div
      className={cn('glass-subtle relative z-20 shrink-0 space-y-2.5 border-b border-border/40 px-6 py-3', className)}
      {...rest}
    >
      {children}
    </div>
  )
}

interface SearchFieldProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
  autoFocus?: boolean
  'data-testid'?: string
}

/** The one search box: magnifier, text, and a clear button once there is text. */
export function SearchField({
  value,
  onChange,
  placeholder,
  className,
  autoFocus,
  'data-testid': testId
}: SearchFieldProps): JSX.Element {
  const { t } = useTranslation()
  const label = placeholder ?? t('common.search')
  return (
    <div className={cn('relative w-full max-w-sm', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.stopPropagation()
            onChange('')
          }
        }}
        placeholder={label}
        aria-label={label}
        autoFocus={autoFocus}
        data-testid={testId}
        className="h-9 pl-9 pr-8"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          title={t('common.clearSearch')}
          aria-label={t('common.clearSearch')}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}
