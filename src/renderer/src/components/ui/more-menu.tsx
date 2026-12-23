import { MoreHorizontal, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export interface MoreItem {
  icon: LucideIcon
  label: string
  onClick: () => unknown
  /** Takes something away for good, or nearly so. */
  danger?: boolean
}

/** Whatever does not apply may stand there as false. */
type Items = readonly (MoreItem | false | null | undefined | '')[]

/** The entries of a menu that some other button opens. */
export function MenuItems({ items }: { items: Items }): JSX.Element {
  return (
    <>
      {items.map(
        (item) =>
          item && (
            <DropdownMenuItem
              key={item.label}
              onSelect={() => void item.onClick()}
              className={cn(item.danger && 'text-destructive focus:text-destructive')}
            >
              <item.icon className={cn('h-4 w-4', !item.danger && 'text-muted-foreground')} />
              {item.label}
            </DropdownMenuItem>
          )
      )}
    </>
  )
}

/** What else can be done with something, behind three dots or a plus. */
export function MoreMenu({
  items,
  icon: Sign = MoreHorizontal,
  label,
  className
}: {
  items: Items
  icon?: LucideIcon
  label?: string
  className?: string
}): JSX.Element {
  const { t } = useTranslation()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          title={label ?? t('common.more')}
          className={cn('h-8 w-8 shrink-0 rounded-lg text-muted-foreground', className)}
        >
          <Sign />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <MenuItems items={items} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
