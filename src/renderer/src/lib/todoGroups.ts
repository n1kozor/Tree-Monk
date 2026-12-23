import type { Todo, TodoPriority } from '@shared/types'

export type TodoGroup = 'overdue' | 'soon' | 'later' | 'undated' | 'done'

const RANK: Record<TodoPriority, number> = { high: 0, normal: 1, low: 2 }

/** The day as it is written in a due date, here and now. */
export const isoDay = (daysFromNow = 0): string => {
  const day = new Date()
  day.setDate(day.getDate() + daysFromNow)
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

export function groupOf({ done, dueDate }: Todo): TodoGroup {
  if (done) return 'done'
  if (!dueDate) return 'undated'
  if (dueDate < isoDay()) return 'overdue'
  return dueDate <= isoDay(7) ? 'soon' : 'later'
}

/** What is due first comes first, then what matters more; of what is done, the latest. */
export function inOrder(a: Todo, b: Todo): number {
  if (a.done && b.done) return b.updatedAt.localeCompare(a.updatedAt)
  if (a.done !== b.done) return a.done ? 1 : -1
  return (
    (a.dueDate || '9999').localeCompare(b.dueDate || '9999') ||
    RANK[a.priority] - RANK[b.priority] ||
    b.createdAt.localeCompare(a.createdAt)
  )
}

/** The to-dos by when they are due; groups without any are left out. */
export function groupTodos(todos: readonly Todo[]): { group: TodoGroup; todos: Todo[] }[] {
  const sorted = [...todos].sort(inOrder)
  return (['overdue', 'soon', 'later', 'undated', 'done'] as const)
    .map((group) => ({ group, todos: sorted.filter((todo) => groupOf(todo) === group) }))
    .filter((g) => g.todos.length > 0)
}
