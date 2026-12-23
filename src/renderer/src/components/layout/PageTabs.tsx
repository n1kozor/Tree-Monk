import type { LucideIcon } from 'lucide-react'
import { PAGE_COLUMN } from '@/components/layout/Page'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn, formatNumber } from '@/lib/utils'

export interface PageTab {
  id: string
  label: string
  icon: LucideIcon
  /** How many entries wait there; none is not said. */
  count?: number
}

/** The parts of a page, in a row under its header. Goes into <Tabs>, with a
 *  <TabsContent> for each of them. */
export function PageTabs({ tabs, label }: { tabs: readonly PageTab[]; label?: string }): JSX.Element {
  return (
    <div data-page-toolbar="" className="shrink-0 border-b border-border/50 bg-background/40">
      <TabsList
        aria-label={label}
        className={cn(
          PAGE_COLUMN,
          'h-auto justify-start gap-1 overflow-x-auto rounded-none border-0 bg-transparent px-4 py-0 shadow-none backdrop-blur-none [scrollbar-width:none]'
        )}
      >
        {tabs.map(({ id, label, icon: Icon, count }) => (
          <TabsTrigger
            key={id}
            value={id}
            className="h-10 shrink-0 gap-2 rounded-none border-b-2 border-transparent px-2.5 text-[13px] text-muted-foreground hover:text-foreground focus-visible:text-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
          >
            <Icon className="h-4 w-4" />
            {label}
            {!!count && <span className="tabular-nums opacity-60">{formatNumber(count)}</span>}
          </TabsTrigger>
        ))}
      </TabsList>
    </div>
  )
}
