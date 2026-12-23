import { useState } from 'react'
import { ListPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PersonAttribute } from '@shared/types'
import { RecordDialog } from '@/components/common/RecordDialog'
import { FactList } from '@/components/person/FactList'
import { AddButton } from '@/components/ui/add-button'
import { SectionCard } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { usePersonData } from '@/hooks/usePersonData'
import { toastUndo } from '@/lib/toastUndo'
import { useAppStore } from '@/store/useAppStore'

function AttributeDialog({
  personId,
  attribute,
  onClose
}: {
  personId: string
  attribute?: PersonAttribute
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const changed = useAppStore((s) => s.bumpPersonSync)
  const [key, setKey] = useState(attribute?.key ?? '')
  const [value, setValue] = useState(attribute?.value ?? '')

  const save = async (): Promise<void> => {
    const input = { key: key.trim(), value: value.trim() || null }
    await (attribute
      ? window.api.attributes.update(attribute.id, input)
      : window.api.attributes.create(personId, input))
    changed()
  }
  const remove = async ({ id, key, value }: PersonAttribute): Promise<void> => {
    await window.api.attributes.remove(id)
    changed()
    toastUndo(t('common.deleted', { name: key }), () =>
      window.api.attributes.create(personId, { key, value }).then(changed)
    )
  }

  return (
    <RecordDialog
      icon={ListPlus}
      title={t(attribute ? 'attributes.edit' : 'attributes.addTitle')}
      valid={!!key.trim()}
      onSave={save}
      onDelete={attribute && (() => remove(attribute))}
      onClose={onClose}
    >
      <Field label={t('attributes.key')}>
        <Input autoFocus value={key} onChange={(e) => setKey(e.target.value)} />
      </Field>
      <Field label={t('attributes.value')}>
        <Input value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
    </RecordDialog>
  )
}

/** What is known about somebody without being an event: height, a haplogroup, the
 *  number of a soldier. */
export function PersonAttributes({ personId }: { personId: string }): JSX.Element {
  const { t } = useTranslation()
  const list = usePersonData<PersonAttribute[]>(() => window.api.attributes.forPerson(personId), [], personId)
  const [editing, setEditing] = useState<PersonAttribute | 'new' | null>(null)
  return (
    <>
      <SectionCard
        icon={ListPlus}
        title={t('attributes.title')}
        note={!list.length && t('attributes.hint')}
        aside={
          <AddButton title={t('attributes.addTitle')} onClick={() => setEditing('new')}>
            {t('common.add')}
          </AddButton>
        }
        bodyClassName="px-2 pb-2"
      >
        {list.length > 0 && (
          <FactList items={list} onOpen={setEditing}>
            {(a) => (
              <span className="flex gap-3">
                <span className="w-2/5 shrink-0 text-muted-foreground">{a.key}</span>
                <span className="min-w-0 flex-1 break-words font-medium">{a.value || '—'}</span>
              </span>
            )}
          </FactList>
        )}
      </SectionCard>
      <FadeOut>
        {editing && (
          <AttributeDialog
            personId={personId}
            attribute={editing === 'new' ? undefined : editing}
            onClose={() => setEditing(null)}
          />
        )}
      </FadeOut>
    </>
  )
}
