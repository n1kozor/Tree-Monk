import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bird } from 'lucide-react'
import { normalizeDate } from '@shared/dates'
import type { SanityFix } from '@shared/types'
import { DateInput } from '@/components/common/DateInput'
import { RecordDialog } from '@/components/common/RecordDialog'
import { Field } from '@/components/ui/label'
import { useDatePlaceholder } from '@/hooks/useDateFormat'
import { fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

export type MarkDeceased = Extract<SanityFix, { kind: 'markDeceased' }>

/** Marks somebody as dead, with the date if it is known. */
export function MarkDeceasedDialog({
  fix,
  onClose,
  onDone
}: {
  fix: MarkDeceased
  onClose: () => void
  onDone: () => Promise<void>
}): JSX.Element {
  const { t } = useTranslation()
  const datePlaceholder = useDatePlaceholder()
  const person = useAppStore((s) => s.peopleById.get(fix.personId))
  const [date, setDate] = useState('')

  const mark = async (): Promise<void> => {
    const deathDate = normalizeDate(date)
    await window.api.people.update(fix.personId, { deceased: true, ...(deathDate && { deathDate }) })
    await onDone()
  }

  return (
    <RecordDialog
      icon={Bird}
      title={t('issues.fix.markDeceasedTitle')}
      note={t('issues.fix.markDeceasedBody', { name: person ? fullName(person) : fix.personName })}
      saveLabel={t('issues.fix.markDeceasedConfirm')}
      onSave={mark}
      onClose={onClose}
    >
      <Field label={t('issues.fix.deathDateOptional')}>
        <DateInput value={date} onValueChange={setDate} placeholder={datePlaceholder} autoFocus />
      </Field>
    </RecordDialog>
  )
}
