import { useTranslation } from 'react-i18next'
import type { Todo } from '@shared/types'
import { toastUndo } from '@/lib/toastUndo'
import { useAppStore } from '@/store/useAppStore'

export function useTodoActions(): { setDone: (todo: Todo, done: boolean) => Promise<void>; remove: (todo: Todo) => Promise<void> } {
  const { t } = useTranslation()
  const refresh = useAppStore((s) => s.refreshTodos)
  return {
    setDone: async ({ id }, done) => {
      await window.api.todos.update(id, { done })
      await refresh()
    },
    remove: async ({ id, createdAt: _, updatedAt: __, ...content }) => {
      await window.api.todos.remove(id)
      await refresh()
      toastUndo(t('common.deleted', { name: content.title || t('todos.untitled') }), () =>
        void window.api.todos.create(content).then(refresh)
      )
    }
  }
}
