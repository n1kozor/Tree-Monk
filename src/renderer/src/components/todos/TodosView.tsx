import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarClock, CalendarDays, CircleCheck, ListChecks, Plus, Search, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { Todo } from '@shared/types'
import { EmptyState } from '@/components/common/EmptyState'
import { CardColumns, Page, PageBody, PageHeader, PageToolbar, SearchField } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { SectionCard } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import type { Tone } from '@/components/ui/icon-tile'
import { Segmented } from '@/components/ui/segmented'
import { norm } from '@/lib/nameMatch'
import { groupTodos, type TodoGroup } from '@/lib/todoGroups'
import { formatNumber, fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { TodoDialog } from './TodoDialog'
import { TodoRow } from './TodoRow'

const LOOK: Record<TodoGroup, { icon: LucideIcon; tone: Tone }> = {
  overdue: { icon: TriangleAlert, tone: 'danger' },
  soon: { icon: CalendarClock, tone: 'time' },
  later: { icon: CalendarDays, tone: 'brand' },
  undated: { icon: ListChecks, tone: 'brand' },
  done: { icon: CircleCheck, tone: 'quiet' }
}

type Shown = 'open' | 'done' | 'all'

/** Everything there is to do in the whole tree. */
export function TodosView(): JSX.Element {
  const { t } = useTranslation()
  const todos = useAppStore((s) => s.todos)
  const peopleById = useAppStore((s) => s.peopleById)
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState<Shown>('open')
  const [editing, setEditing] = useState<Todo | 'new' | null>(null)

  const open = todos.filter((todo) => !todo.done).length
  const counts: Record<Shown, number> = { open, done: todos.length - open, all: todos.length }

  const groups = useMemo(() => {
    const wanted = norm(query)
    return groupTodos(
      todos.filter((todo) => {
        if (shown !== 'all' && todo.done !== (shown === 'done')) return false
        const people = todo.personIds.flatMap((id) => peopleById.get(id) ?? [])
        return norm([todo.title, todo.note, ...people.map(fullName)].join(' ')).includes(wanted)
      })
    )
  }, [todos, query, shown, peopleById])

  const add = (
    <Button onClick={() => setEditing('new')}>
      <Plus />
      {t('todos.new')}
    </Button>
  )

  return (
    <Page>
      <PageHeader
        view="todos"
        subtitle={todos.length ? t('todos.openCount', { count: open }) : t('todos.subtitle')}
        actions={add}
      />
      <PageToolbar className="flex flex-wrap items-center gap-2.5 space-y-0">
        <SearchField value={query} onChange={setQuery} className="min-w-44 max-w-xs flex-1" />
        <Segmented
          value={shown}
          onChange={setShown}
          options={(['open', 'done', 'all'] as const).map((value) => ({
            value,
            label: t(`todos.filter${value[0].toUpperCase()}${value.slice(1)}`),
            count: counts[value]
          }))}
        />
      </PageToolbar>

      {groups.length > 0 ? (
        <PageBody>
          <CardColumns>
            {groups.map(({ group, todos: list }) => (
              <SectionCard
                key={group}
                {...LOOK[group]}
                title={t(`todos.group.${group}`)}
                aside={<span className="text-xs tabular-nums text-muted-foreground">{formatNumber(list.length)}</span>}
                bodyClassName="px-2 pb-2"
              >
                {list.map((todo) => (
                  <TodoRow key={todo.id} todo={todo} onOpen={() => setEditing(todo)} />
                ))}
              </SectionCard>
            ))}
          </CardColumns>
        </PageBody>
      ) : query ? (
        <EmptyState icon={Search} title={t('todos.noMatch')}>
          <Button variant="outline" onClick={() => setQuery('')}>
            {t('people.clear')}
          </Button>
        </EmptyState>
      ) : todos.length ? (
        <EmptyState icon={CircleCheck} title={t(shown === 'done' ? 'todos.noneDone' : 'todos.allDone')} />
      ) : (
        <EmptyState icon={ListChecks} title={t('todos.emptyTitle')} note={t('todos.empty')}>
          {add}
        </EmptyState>
      )}

      <FadeOut>
        {editing && <TodoDialog todo={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      </FadeOut>
    </Page>
  )
}
