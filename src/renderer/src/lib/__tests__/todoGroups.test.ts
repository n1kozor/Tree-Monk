import { describe, expect, it } from 'vitest'
import type { Todo } from '@shared/types'
import { groupTodos, isoDay } from '../todoGroups'

const todo = (id: string, facts: Partial<Todo> = {}): Todo => ({
  id,
  title: id,
  note: null,
  done: false,
  priority: 'normal',
  dueDate: null,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  personIds: [],
  ...facts
})

describe('groupTodos', () => {
  it('sorts by when things are due', () => {
    const groups = groupTodos([
      todo('someday'),
      todo('urgent someday', { priority: 'high' }),
      todo('late', { dueDate: isoDay(-1) }),
      todo('today', { dueDate: isoDay() }),
      todo('in a week', { dueDate: isoDay(7) }),
      todo('in eight days', { dueDate: isoDay(8) }),
      todo('done', { done: true, dueDate: isoDay(-30) }),
      todo('done later', { done: true, updatedAt: '2026-02-01' })
    ])
    expect(groups.map((g) => [g.group, g.todos.map((t) => t.id)])).toEqual([
      ['overdue', ['late']],
      ['soon', ['today', 'in a week']],
      ['later', ['in eight days']],
      ['undated', ['urgent someday', 'someday']],
      ['done', ['done later', 'done']]
    ])
  })
})
