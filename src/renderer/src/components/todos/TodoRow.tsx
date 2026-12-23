import { useTranslation } from 'react-i18next'
import { CalendarClock, Trash2 } from 'lucide-react'
import type { Todo } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useDateFormat } from '@/hooks/useDateFormat'
import { groupOf } from '@/lib/todoGroups'
import { cn, fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useTodoActions } from './useTodoActions'

/** A to-do in a list: ticked off right here, opened with a click. */
export function TodoRow({
  todo,
  about,
  onOpen
}: {
  todo: Todo
  /** On this person's own page: only the others are named. */
  about?: string
  onOpen: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  const peopleById = useAppStore((s) => s.peopleById)
  const selectPerson = useAppStore((s) => s.selectPerson)
  const { setDone, remove } = useTodoActions()
  const title = todo.title || t('todos.untitled')
  const people = todo.personIds.flatMap((id) => (id !== about && peopleById.get(id)) || [])
  const overdue = groupOf(todo) === 'overdue'

  return (
    <div className="group relative flex items-start gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-foreground/[0.04]">
      <input
        type="checkbox"
        checked={todo.done}
        onChange={(e) => void setDone(todo, e.target.checked)}
        title={t(todo.done ? 'todos.markOpen' : 'todos.markDone')}
        aria-label={`${t(todo.done ? 'todos.markOpen' : 'todos.markDone')}: ${title}`}
        className="relative z-10 mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-primary"
      />
      <div className="min-w-0 flex-1 space-y-1 text-[13px] leading-5">
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={onOpen}
            // The whole row opens it; what else can be pressed lies above.
            className={cn(
              'min-w-0 text-left font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring',
              todo.done && 'text-muted-foreground line-through'
            )}
          >
            {title}
          </button>
          {todo.priority !== 'normal' && !todo.done && (
            <Badge tone={todo.priority === 'high' ? 'danger' : 'quiet'}>{t(`todos.priority.${todo.priority}`)}</Badge>
          )}
        </div>
        {todo.note && <p className="line-clamp-3 whitespace-pre-wrap text-muted-foreground">{todo.note}</p>}
        {(todo.dueDate || people.length > 0) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            {todo.dueDate && (
              <span
                className={cn(
                  'flex items-center gap-1.5 tabular-nums',
                  overdue ? 'font-medium text-destructive' : 'text-muted-foreground'
                )}
              >
                <CalendarClock className="h-3.5 w-3.5" />
                {formatDate(todo.dueDate)}
                {overdue && about && ` · ${t('todos.overdue')}`}
              </span>
            )}
            {people.map((person) => (
              <button
                key={person.id}
                type="button"
                onClick={() => selectPerson(person.id)}
                className="relative z-10 flex min-w-0 items-center gap-1.5 rounded-md hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <PersonAvatar personId={person.id} name={fullName(person)} sex={person.sex} className="h-5 w-5 shrink-0" />
                <span className="truncate">{fullName(person)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <Button
        variant="ghost"
        size="icon"
        title={t('common.delete')}
        onClick={() => void remove(todo)}
        className="relative z-10 -my-1.5 -mr-1.5 shrink-0 text-muted-foreground opacity-0 hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100"
      >
        <Trash2 />
      </Button>
    </div>
  )
}
