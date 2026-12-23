import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link2, UserPlus } from 'lucide-react'
import { normalizeDate } from '@shared/dates'
import type { Sex } from '@shared/types'
import { DateInput } from '@/components/common/DateInput'
import { ExistingPersonPicker } from '@/components/common/ExistingPersonPicker'
import { PlaceInput } from '@/components/common/PlaceInput'
import { RecordForm } from '@/components/common/RecordDialog'
import { NameFields, SexField } from '@/components/person/PersonFields'
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog'
import { Field } from '@/components/ui/label'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { useDatePlaceholder } from '@/hooks/useDateFormat'
import type { RelativeDetails } from '@/lib/familyEdits'
import { useAppStore } from '@/store/useAppStore'

const RELATIONS = ['birth', 'adopted', 'foster', 'step'] as const

/** Asks for somebody: a new person, or one who is in the tree already. */
export function RelativeDialog({
  title,
  surname: likelySurname = '',
  sex: likelySex = 'U',
  lockSex,
  start = 'new',
  exclude,
  withMarriage,
  withRelation,
  onPick,
  onClose
}: {
  title: string
  surname?: string
  sex?: Sex
  /** A father or a mother: the sex is not asked for. */
  lockSex?: boolean
  start?: 'new' | 'existing'
  /** Who does not come into question. */
  exclude?: Set<string>
  /** A partner: also when and where they married. */
  withMarriage?: boolean
  /** A child: also whether by birth. */
  withRelation?: boolean
  /** Whoever it is, they are in the tree by now. */
  onPick: (personId: string, details: RelativeDetails) => unknown
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const datePlaceholder = useDatePlaceholder()
  const [way, setWay] = useState(start)
  const [given, setGiven] = useState('')
  const [surname, setSurname] = useState(likelySurname)
  const [sex, setSex] = useState<Sex>(likelySex)
  const [birth, setBirth] = useState('')
  const [wedding, setWedding] = useState({ date: '', place: '' })
  const [relation, setRelation] = useState<(typeof RELATIONS)[number]>('birth')

  const details: RelativeDetails = {
    ...(withMarriage && {
      marriage: { date: normalizeDate(wedding.date) || null, place: wedding.place.trim() || null }
    }),
    // Being their child by birth is what a family says anyway: nothing to store.
    ...(withRelation && { relation: relation === 'birth' ? null : relation })
  }
  // Somebody without a name can be added (“a mother, unknown”), nobody at all cannot.
  const somebody = !!(given.trim() || surname.trim() || birth.trim()) || sex !== 'U'

  const create = async (): Promise<void> => {
    const person = await window.api.people.create({
      givenName: given.trim(),
      surname: surname.trim(),
      sex,
      birthDate: normalizeDate(birth) || null
    })
    await useAppStore.getState().refreshPeople()
    await onPick(person.id, details)
  }

  const about = (
    <>
      {withMarriage && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={`${t('person.marriage')} · ${t('person.date')}`}>
            <DateInput
              value={wedding.date}
              placeholder={datePlaceholder}
              onValueChange={(date) => setWedding((w) => ({ ...w, date }))}
            />
          </Field>
          <Field label={`${t('person.marriage')} · ${t('person.place')}`}>
            <PlaceInput value={wedding.place} onChange={(place) => setWedding((w) => ({ ...w, place }))} />
          </Field>
        </div>
      )}
      {withRelation && (
        <Field label={t('childRelation.titleBoth')}>
          <Select
            className="w-full"
            label={t('childRelation.titleBoth')}
            value={relation}
            onChange={setRelation}
            options={RELATIONS.map((value) => ({ value, label: t(`childRelation.${value}`) }))}
          />
        </Field>
      )}
    </>
  )

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader icon={UserPlus} title={title} />
        <Segmented
          fill
          value={way}
          onChange={setWay}
          options={[
            { value: 'new', label: t('addPerson.createNew'), icon: <UserPlus className="h-4 w-4" /> },
            { value: 'existing', label: t('addPerson.attachExisting'), icon: <Link2 className="h-4 w-4" /> }
          ]}
        />
        {way === 'existing' ? (
          <div className="space-y-4">
            {about}
            <ExistingPersonPicker
              excludeIds={exclude}
              onPick={({ id }) => {
                void onPick(id, details)
                onClose()
              }}
            />
          </div>
        ) : (
          <RecordForm valid={somebody} saveLabel={t('common.add')} onSave={create} onClose={onClose}>
            <NameFields autoFocus given={given} surname={surname} onGiven={setGiven} onSurname={setSurname} />
            {!lockSex && <SexField value={sex} onChange={setSex} />}
            <Field label={`${t('person.birth')} · ${t('person.date')}`}>
              <DateInput value={birth} placeholder={datePlaceholder} onValueChange={setBirth} />
            </Field>
            {about}
          </RecordForm>
        )}
      </DialogContent>
    </Dialog>
  )
}
