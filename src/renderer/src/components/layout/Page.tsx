import { forwardRef, type HTMLAttributes, type ReactNode } from 'react'
import { Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { IconTile } from '@/components/ui/icon-tile'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { VIEW_META } from '@/lib/viewMeta'
import type { View } from '@/store/useAppStore'

/*
 * The page skeleton every view shares, so moving between pages never shifts
 * the ground under the user:
 *
 *   <Page>
 *     <PageHeader view="people" subtitle=… actions=… />   fixed
 *     <PageToolbar>search · filters</PageToolbar>          fixed, optional
 *     <PageBody>…</PageBody>                                scrolls
 *   </Page>
 *
 * The header shows the same icon and name as the sidebar (VIEW_META), in the
 * same place and size on every page. All three share one column, so their left
 * and right edges line up at any window size. Full-canvas pages (tree, map,
 * board) keep the whole surface for drawing and float their controls instead.
 */

/** The column everything on a page stands in. */
export const PAGE_COLUMN = 'mx-auto w-full max-w-[1720px] px-6'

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
  /** Stands in the place of icon, title and subtitle: a page about somebody. */
  head?: ReactNode
  /** In place of the entry's own, on a page of a plugin. */
  iconNode?: ReactNode
  title?: ReactNode
  subtitle?: ReactNode
  /** Buttons and pickers on the right. */
  actions?: ReactNode
}

export function PageHeader({ view, head, iconNode, title, subtitle, actions }: PageHeaderProps): JSX.Element {
  const { t } = useTranslation()
  const entry = view && VIEW_META[view]

  return (
    <header
      data-page-header=""
      // Header and toolbar are one block: only the last of them has the line below.
      className="shrink-0 border-b border-border/50 bg-background/40 [&:has(+[data-page-toolbar])]:border-b-0"
    >
      <div className={cn(PAGE_COLUMN, 'flex min-h-[3.75rem] flex-wrap items-center gap-x-4 gap-y-2 py-3')}>
        <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
          {head ?? (
            <>
              <IconTile icon={iconNode ? undefined : entry?.icon}>{iconNode}</IconTile>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-semibold leading-tight">{title ?? (entry && t(entry.labelKey))}</h1>
                {subtitle && (
                  <p
                    title={typeof subtitle === 'string' ? subtitle : undefined}
                    className="truncate text-xs leading-snug text-muted-foreground"
                  >
                    {subtitle}
                  </p>
                )}
              </div>
            </>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div>}
      </div>
    </header>
  )
}

/** The row under the header for search and filters. */
export function PageToolbar({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>): JSX.Element {
  return (
    <div data-page-toolbar="" className="relative z-20 shrink-0 border-b border-border/50 bg-background/40" {...rest}>
      <div className={cn(PAGE_COLUMN, 'space-y-2.5 pb-3', className)}>{children}</div>
    </div>
  )
}

/** What scrolls under the header; the ref is the scrolling element. The scrollbar (10px, see
 *  index.css) lies in the margin of the column, which keeps the edges it has in the header. */
export const PageBody = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...rest }, ref) => (
    <div
      ref={ref}
      className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]"
      {...rest}
    >
      <div className="-mr-2.5 h-full">
        <div className={cn(PAGE_COLUMN, 'py-5', className)}>{children}</div>
      </div>
    </div>
  )
)
PageBody.displayName = 'PageBody'

/** A body that does not scroll itself, for one card that does — a table, say, whose
 *  head has to stay in view. */
export function PageFill({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>): JSX.Element {
  return (
    <div className={cn(PAGE_COLUMN, 'flex min-h-0 flex-1 flex-col py-5', className)} {...rest}>
      {children}
    </div>
  )
}

/** Cards of different heights beside each other where there is room for it, read
 *  downwards. A single one takes the whole width. */
export function CardColumns({ children }: { children: ReactNode[] }): JSX.Element {
  return (
    <div className={cn('gap-4 [&>*:last-child]:mb-0 [&>*]:mb-4 [&>*]:break-inside-avoid', children.length > 1 && '[columns:2_22rem]')}>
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
        className="pl-9 pr-8 text-[13px]"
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
