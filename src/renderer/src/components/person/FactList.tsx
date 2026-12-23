import { useState, type ReactNode } from 'react'
import { GripVertical } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ListRow } from '@/components/ui/list-row'
import { cn } from '@/lib/utils'

/** What is written down of one kind — events, occupations, names. A click opens an
 *  entry; where the order says something it is dragged into its place. */
export function FactList<T extends { id: string }>({
  items,
  onOpen,
  onReorder,
  children
}: {
  items: readonly T[]
  onOpen: (item: T) => void
  onReorder?: (ids: string[]) => void
  children: (item: T) => ReactNode
}): JSX.Element {
  const { t } = useTranslation()
  const [dragged, setDragged] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)

  /** It takes the place of the one it was dropped on. */
  const drop = (target: string): void => {
    const ids = items.map((item) => item.id)
    const to = ids.indexOf(target)
    if (dragged && dragged !== target) {
      const rest = ids.filter((id) => id !== dragged)
      rest.splice(to, 0, dragged)
      onReorder?.(rest)
    }
    setDragged(null)
    setOver(null)
  }

  return (
    <ul>
      {items.map((item) => (
        <li
          key={item.id}
          onDragOver={(e) => {
            if (!dragged) return
            e.preventDefault()
            setOver(item.id)
          }}
          onDrop={(e) => {
            e.preventDefault()
            drop(item.id)
          }}
          className={cn(
            'group relative rounded-lg',
            dragged === item.id && 'opacity-40',
            dragged && over === item.id && dragged !== item.id && 'bg-primary/[0.08]'
          )}
        >
          <ListRow onClick={() => onOpen(item)}>
            <span className="min-w-0 flex-1 leading-5">{children(item)}</span>
          </ListRow>
          {onReorder && items.length > 1 && (
            <span
              draggable
              title={t('common.dragToReorder')}
              onDragStart={() => setDragged(item.id)}
              onDragEnd={() => {
                setDragged(null)
                setOver(null)
              }}
              className="absolute inset-y-0 left-0 grid w-3 cursor-grab place-items-center text-muted-foreground/60 opacity-0 active:cursor-grabbing group-hover:opacity-100"
            >
              <GripVertical className="h-3.5 w-3.5 shrink-0" />
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

/** Its name, when it was, and what else is known about it. */
export function FactText({
  title,
  when,
  children
}: {
  title: ReactNode
  when?: ReactNode
  children?: ReactNode
}): JSX.Element {
  return (
    <>
      <span className="flex items-baseline gap-3">
        <span className="min-w-0 flex-1 font-medium">{title}</span>
        {when && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{when}</span>}
      </span>
      {children && <span className="line-clamp-3 block whitespace-pre-wrap text-muted-foreground">{children}</span>}
    </>
  )
}
