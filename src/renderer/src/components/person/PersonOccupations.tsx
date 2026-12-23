import { useState } from 'react'
import { Briefcase } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Occupation } from '@shared/types'
import { normalizeDate } from '@shared/dates'
import { DateInput } from '@/components/common/DateInput'
import { RecordDialog } from '@/components/common/RecordDialog'
import { SuggestInput } from '@/components/common/SuggestInput'
import { FactList, FactText } from '@/components/person/FactList'
import { AddButton } from '@/components/ui/add-button'
import { SectionCard } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import { Field } from '@/components/ui/label'
import { useDatePlaceholder, usePeriodFormat } from '@/hooks/useDateFormat'
import { usePersonData } from '@/hooks/usePersonData'
import { toastUndo } from '@/lib/toastUndo'
import { useAppStore } from '@/store/useAppStore'

/** The tree's own list, too, is told about it: it weighs in the quality of the data. */
function changed(): void {
  void useAppStore.getState().refreshOccupations()
  useAppStore.getState().bumpPersonSync()
}

function OccupationDialog({
  personId,
  occupation,
  onClose
}: {
  personId: string
  occupation?: Occupation
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const datePlaceholder = useDatePlaceholder()
  const [title, setTitle] = useState(occupation?.title ?? '')
  const [from, setFrom] = useState(occupation?.startDate ?? '')
  const [to, setTo] = useState(occupation?.endDate ?? '')

  const save = async (): Promise<void> => {
    const input = {
      title: title.trim(),
      startDate: normalizeDate(from) || null,
      endDate: normalizeDate(to) || null
    }
    await (occupation
      ? window.api.occupations.update(occupation.id, input)
      : window.api.occupations.create(personId, input))
    changed()
  }
  const remove = async ({ id, personId: owner, ...content }: Occupation): Promise<void> => {
    await window.api.occupations.remove(id)
    changed()
    toastUndo(t('common.deleted', { name: content.title }), () =>
      window.api.occupations.create(owner, content).then(changed)
    )
  }

  return (
    <RecordDialog
      icon={Briefcase}
      title={t(occupation ? 'person.editOccupation' : 'person.addOccupation')}
      valid={!!title.trim()}
      onSave={save}
      onDelete={occupation && (() => remove(occupation))}
      onClose={onClose}
    >
      <Field label={t('person.occupation')}>
        <SuggestInput autoFocus from="occupation" value={title} onValueChange={setTitle} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('events.from')}>
          <DateInput value={from} onValueChange={setFrom} placeholder={datePlaceholder} />
        </Field>
        <Field label={t('events.to')}>
          <DateInput value={to} onValueChange={setTo} placeholder={datePlaceholder} />
        </Field>
      </div>
    </RecordDialog>
  )
}

/** What they did for a living, and when. */
export function PersonOccupations({ personId }: { personId: string }): JSX.Element {
  const { t } = useTranslation()
  const period = usePeriodFormat()
  const list = usePersonData<Occupation[]>(() => window.api.occupations.listForPerson(personId), [], personId)
  const [editing, setEditing] = useState<Occupation | 'new' | null>(null)
  return (
    <>
      <SectionCard
        icon={Briefcase}
        title={t('person.occupation')}
        note={!list.length && t('person.occupationHint')}
        aside={
          <AddButton title={t('person.addOccupation')} onClick={() => setEditing('new')}>
            {t('common.add')}
          </AddButton>
        }
        bodyClassName="px-2 pb-2"
      >
        {list.length > 0 && (
          <FactList
            items={list}
            onOpen={setEditing}
            onReorder={(ids) => void window.api.occupations.reorder(ids).then(changed)}
          >
            {(o) => (
              <FactText title={o.title || '—'} when={period(o.startDate, o.endDate)}>
                {o.note}
              </FactText>
            )}
          </FactList>
        )}
      </SectionCard>
      <FadeOut>
        {editing && (
          <OccupationDialog
            personId={personId}
            occupation={editing === 'new' ? undefined : editing}
            onClose={() => setEditing(null)}
          />
        )}
      </FadeOut>
    </>
  )
}
