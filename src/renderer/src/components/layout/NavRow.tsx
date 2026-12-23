import * as React from 'react'
import type { LucideIcon } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

interface NavRowProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: LucideIcon
  label: string
  /** Only the icon fits; the name moves into a tooltip. */
  collapsed: boolean
  active?: boolean
  /** A count behind the name; 0 shows nothing. */
  badge?: number
  badgeClassName?: string
  iconClassName?: string
}

/** One entry of the sidebar. */
export const NavRow = React.forwardRef<HTMLButtonElement, NavRowProps>(
  ({ icon: Icon, label, collapsed, active, badge = 0, badgeClassName, iconClassName, className, ...props }, ref) => {
    const row = (
      <button
        ref={ref}
        type="button"
        aria-current={active ? 'page' : undefined}
        aria-label={collapsed ? label : undefined}
        className={cn(
          'relative flex h-[--nav-row] shrink-0 items-center rounded-xl text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
          collapsed ? 'w-10 justify-center' : 'w-full gap-3 px-3',
          active
            ? 'tm-chosen font-semibold'
            : 'text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground data-[state=open]:bg-foreground/[0.06] data-[state=open]:text-foreground',
          className
        )}
        {...props}
      >
        <Icon className={cn('h-[18px] w-[18px] shrink-0', iconClassName)} />
        {!collapsed && <span className="truncate">{label}</span>}
        {badge > 0 && (
          <span
            className={cn(
              'grid place-items-center rounded-full bg-foreground/[0.08] text-[11px] font-semibold leading-none tabular-nums text-muted-foreground',
              collapsed ? 'absolute -right-0.5 -top-0.5 h-4 min-w-4 px-1 text-[10px]' : 'ml-auto h-5 min-w-5 px-1.5',
              badgeClassName
            )}
          >
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </button>
    )
    // A menu trigger brings its own props (and ref) for the button, so the
    // tooltip has to wrap it from outside.
    return collapsed ? (
      <Tooltip>
        <TooltipTrigger asChild>{row}</TooltipTrigger>
        <TooltipContent side="right">{label}</TooltipContent>
      </Tooltip>
    ) : (
      row
    )
  }
)
NavRow.displayName = 'NavRow'
