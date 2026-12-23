import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ListChecks } from 'lucide-react'
import type { Todo, TodoInput, TodoPriority } from '@shared/types'
import { PeopleField } from '@/components/common/PeopleField'
import { RecordDialog } from '@/components/common/RecordDialog'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { Segmented } from '@/components/ui/segmented'
import { Textarea } from '@/components/ui/textarea'
import { useAppStore } from '@/store/useAppStore'

/** Writes down something to do, or changes it. Mount it anew for each. */
export function TodoDialog({
  todo,
  about,
  onClose
}: {
  /** The one to change; otherwise it is a new one. */
  todo?: Todo
  /** Who a new one belongs to. */
  about?: string
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const refresh = useAppStore((s) => s.refreshTodos)
  const [title, setTitle] = useState(todo?.title ?? '')
  const [note, setNote] = useState(todo?.note ?? '')
  const [priority, setPriority] = useState<TodoPriority>(todo?.priority ?? 'normal')
  const [dueDate, setDueDate] = useState(todo?.dueDate ?? '')
  const [personIds, setPersonIds] = useState(todo?.personIds ?? (about ? [about] : []))

  const save = async (): Promise<void> => {
    const input: TodoInput = {
      title: title.trim(),
      note: note.trim() || null,
      priority,
      dueDate: dueDate || null,
      personIds
    }
    await (todo ? window.api.todos.update(todo.id, input) : window.api.todos.create(input))
    await refresh()
  }

  return (
    <RecordDialog
      icon={ListChecks}
      title={t(todo ? 'todos.editTitle' : 'todos.newTitle')}
      wide
      valid={!!title.trim()}
      onSave={save}
      onClose={onClose}
    >
      <Field label={t('todos.fieldTitle')}>
        <Input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('todos.titlePlaceholder')}
        />
      </Field>
      <Field label={t('todos.fieldNote')}>
        <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('todos.fieldPriority')}>
          <Segmented
            fill
            aria-label={t('todos.fieldPriority')}
            value={priority}
            onChange={setPriority}
            options={(['high', 'normal', 'low'] as const).map((value) => ({
              value,
              label: t(`todos.priority.${value}`)
            }))}
          />
        </Field>
        <Field label={t('todos.fieldDue')}>
          <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
      </div>
      <Field label={t('todos.fieldPeople')}>
        <PeopleField value={personIds} onChange={setPersonIds} near={about} />
      </Field>
    </RecordDialog>
  )
}
