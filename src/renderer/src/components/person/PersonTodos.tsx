import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ListChecks } from 'lucide-react'
import type { Todo } from '@shared/types'
import { TodoDialog } from '@/components/todos/TodoDialog'
import { TodoRow } from '@/components/todos/TodoRow'
import { AddButton } from '@/components/ui/add-button'
import { SectionCard } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import { inOrder } from '@/lib/todoGroups'
import { useAppStore } from '@/store/useAppStore'

/** What there is to do about one person. */
export function PersonTodos({ personId }: { personId: string }): JSX.Element {
  const { t } = useTranslation()
  const todos = useAppStore((s) => s.todosByPerson.get(personId))
  const [editing, setEditing] = useState<Todo | 'new' | null>(null)
  return (
    <>
      <SectionCard
        icon={ListChecks}
        title={t('nav.todos')}
        note={!todos && t('todos.personEmpty')}
        aside={<AddButton onClick={() => setEditing('new')}>{t('todos.new')}</AddButton>}
        bodyClassName="px-2 pb-2"
      >
        {todos &&
          [...todos]
            .sort(inOrder)
            .map((todo) => <TodoRow key={todo.id} todo={todo} about={personId} onOpen={() => setEditing(todo)} />)}
      </SectionCard>
      <FadeOut>
        {editing && (
          <TodoDialog todo={editing === 'new' ? undefined : editing} about={personId} onClose={() => setEditing(null)} />
        )}
      </FadeOut>
    </>
  )
}
