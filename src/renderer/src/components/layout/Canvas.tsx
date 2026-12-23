import { forwardRef, useLayoutEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/*
 * Pages that are one drawing — the tree, the map, the board — have no header. Their
 * tools float over the drawing, in glass, on the same edges a header would have:
 *
 *   <CanvasBar end={…}>…</CanvasBar>           along the top
 *   <FloatingPanel title=…>…</FloatingPanel>    under it, on either side
 *   <CanvasFoot end={…}>…</CanvasFoot>          along the bottom
 */

/** What a drawing should leave free above and below, so that no tool covers it. */
export const CANVAS_INSET = { top: 72, bottom: 72 }

/**
 * Tools at the left and, in `end`, at the right; between them the drawing can still
 * be dragged. Where the row gets too narrow, the words beside the icons go first:
 * whatever carries `group-data-[tight]/bar:hidden`.
 */
export function CanvasBar({ end, children }: { end?: ReactNode; children?: ReactNode }): JSX.Element {
  const bar = useRef<HTMLDivElement>(null)
  const tools = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const fit = (): void => {
      const [first] = tools.current!.children
      bar.current!.toggleAttribute('data-tight', false)
      const rows = first ? tools.current!.offsetHeight / (first as HTMLElement).offsetHeight : 1
      bar.current!.toggleAttribute('data-tight', rows > 1.5)
    }
    fit()
    const resized = new ResizeObserver(fit)
    resized.observe(bar.current!)
    return () => resized.disconnect()
  })
  return (
    <div
      ref={bar}
      className="group/bar pointer-events-none absolute inset-x-6 top-4 z-30 flex items-start justify-between gap-2.5"
    >
      <div ref={tools} className="flex min-w-0 flex-wrap items-center gap-2.5 [&>*]:pointer-events-auto">
        {children}
      </div>
      <div className="flex shrink-0 items-center gap-2.5 [&>*]:pointer-events-auto">{end}</div>
    </div>
  )
}

/** The same along the bottom: `children` in the middle, `end` at the right. */
export function CanvasFoot({ end, children }: { end?: ReactNode; children?: ReactNode }): JSX.Element {
  return (
    <div className="pointer-events-none absolute inset-x-6 bottom-4 z-20 flex items-end justify-center gap-2.5 [&>*]:pointer-events-auto">
      {end && <div className="!pointer-events-none flex-1" />}
      {children}
      {end && <div className="!pointer-events-none flex flex-1 justify-end [&>*]:pointer-events-auto">{end}</div>}
    </div>
  )
}

/** The glass several small tools share. */
export function ToolGroup({ className, children }: { className?: string; children: ReactNode }): JSX.Element {
  return (
    <div className={cn('glass-subtle inline-flex h-9 items-center gap-0.5 rounded-xl p-[3px]', className)}>{children}</div>
  )
}

/** One of a <ToolGroup>. */
export const GroupedTool = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { icon?: ReactNode }
>(({ icon, className, children, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    className={cn(
      'inline-flex h-7 min-w-7 items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] px-2 text-[13px] font-medium text-muted-foreground transition-colors enabled:hover:bg-accent/70 enabled:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0',
      className
    )}
    {...props}
  >
    {icon}
    {children}
  </button>
))
GroupedTool.displayName = 'GroupedTool'

/** A tool that stands alone; `pressed` while the panel it opens is there. */
export const ToolButton = forwardRef<
  HTMLButtonElement,
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'> & {
    icon: ReactNode
    /** The tooltip — and all that is left of the button in a narrow bar. */
    title: string
    pressed?: boolean
  }
>(({ icon, title, pressed, className, children, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    title={title}
    aria-pressed={pressed}
    className={cn(
      'glass-subtle inline-flex h-9 min-w-9 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-2.5 text-[13px] font-medium transition-colors enabled:hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0',
      pressed && 'tm-chosen border-primary/40',
      className
    )}
    {...props}
  >
    {icon}
    {children && <span className="group-data-[tight]/bar:hidden">{children}</span>}
  </button>
))
ToolButton.displayName = 'ToolButton'

/** Settings beside the drawing they change. */
export function FloatingPanel({
  title,
  side = 'right',
  actions,
  onClose,
  className,
  children,
  'data-testid': testId
}: {
  title: ReactNode
  side?: 'left' | 'right'
  /** To the right of the title. */
  actions?: ReactNode
  onClose?: () => void
  className?: string
  children: ReactNode
  'data-testid'?: string
}): JSX.Element {
  const { t } = useTranslation()
  return (
    <section
      data-testid={testId}
      className={cn(
        'glass-strong absolute top-[3.75rem] z-20 flex max-h-[calc(100%-7.75rem)] w-72 flex-col overflow-hidden rounded-2xl text-popover-foreground',
        side === 'left' ? 'left-6' : 'right-6',
        className
      )}
    >
      <header className="flex h-11 shrink-0 items-center gap-0.5 border-b border-border/50 pl-4 pr-1.5">
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h2>
        {actions}
        {onClose && (
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={onClose} title={t('common.close')}>
            <X />
          </Button>
        )}
      </header>
      <div className="min-h-0 divide-y divide-border/50 overflow-y-auto">{children}</div>
    </section>
  )
}

/** Settings that belong together, in a <FloatingPanel>. */
export function PanelGroup({
  title,
  aside,
  className,
  children
}: {
  title?: ReactNode
  aside?: ReactNode
  className?: string
  children: ReactNode
}): JSX.Element {
  return (
    <section className={cn('space-y-3 p-4', className)}>
      {title && (
        <div className="flex items-center justify-between gap-2">
          <h3 className="tm-heading">{title}</h3>
          {aside}
        </div>
      )}
      {children}
    </section>
  )
}
