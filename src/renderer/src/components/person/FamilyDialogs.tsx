import { useState } from 'react'
import { Heart, Link2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ChildRelation, Family, Person } from '@shared/types'
import { DateInput } from '@/components/common/DateInput'
import { PlaceInput } from '@/components/common/PlaceInput'
import { RecordDialog } from '@/components/common/RecordDialog'
import { Field } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useDatePlaceholder } from '@/hooks/useDateFormat'
import { smartNormalizeDate } from '@/lib/smartDate'
import { fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

/** What is known about a couple: what they are to each other, since when and where. */
export function MarriageDialog({
  family,
  couple,
  onClose
}: {
  family: Family
  /** Their names. */
  couple: string
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const datePlaceholder = useDatePlaceholder()
  const refreshFamilies = useAppStore((s) => s.refreshFamilies)
  const [form, setForm] = useState({
    relationship: family.relationship ?? '',
    order: String(family.marriageOrder ?? ''),
    date: family.marriageDate ?? '',
    place: family.marriagePlace ?? '',
    notes: family.notes ?? ''
  })
  const change = (part: Partial<typeof form>): void => setForm((f) => ({ ...f, ...part }))

  const save = async (): Promise<void> => {
    await window.api.families.update(family.id, {
      relationship: (form.relationship || null) as Family['relationship'],
      marriageOrder: Number(form.order) || null,
      marriageDate: (await smartNormalizeDate(form.date)) || null,
      marriagePlace: form.place.trim() || null,
      notes: form.notes.trim() || null
    })
    await refreshFamilies()
  }

  return (
    <RecordDialog icon={Heart} title={t('person.marriageDetails')} note={couple} onSave={save} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('relationship.title')}>
          <Select
            className="w-full"
            label={t('relationship.title')}
            value={form.relationship}
            onChange={(relationship) => change({ relationship })}
            options={(['', 'partner', 'none', 'other'] as const).map((value) => ({
              value,
              label: t(`relationship.${value || 'married'}`)
            }))}
          />
        </Field>
        <Field label={t('person.marriageOrderLabel')}>
          <Select
            className="w-full"
            label={t('person.marriageOrderLabel')}
            value={form.order}
            onChange={(order) => change({ order })}
            options={['', '1', '2', '3', '4', '5', '6'].map((value) => ({ value, label: value ? `${value}.` : '—' }))}
          />
        </Field>
        <Field label={t('person.date')}>
          <DateInput value={form.date} onValueChange={(date) => change({ date })} placeholder={datePlaceholder} />
        </Field>
        <Field label={t('person.place')}>
          <PlaceInput value={form.place} onChange={(place) => change({ place })} />
        </Field>
      </div>
      <Field label={t('person.notes')}>
        <Textarea rows={3} value={form.notes} onChange={(e) => change({ notes: e.target.value })} />
      </Field>
    </RecordDialog>
  )
}

const PARENTS = [
  { role: 'father', side: 'husbandId' },
  { role: 'mother', side: 'wifeId' }
] as const

/** How a child belongs to each of its parents: by birth or in another way. */
export function ChildRelationDialog({
  family,
  child,
  onClose
}: {
  family: Family
  child: Person
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const refreshFamilies = useAppStore((s) => s.refreshFamilies)
  const [relations, setRelations] = useState({
    father: family.childRelations?.[child.id]?.father ?? null,
    mother: family.childRelations?.[child.id]?.mother ?? null
  })
  const present = PARENTS.flatMap(({ role, side }) => {
    const parent = peopleById.get(family[side] ?? '')
    return parent ? [{ role, parent }] : []
  })
  const save = async (): Promise<void> => {
    for (const { role } of present)
      await window.api.families.setChildRelation(family.id, child.id, role, relations[role])
    await refreshFamilies()
  }

  return (
    <RecordDialog icon={Link2} title={t('childRelation.title')} note={fullName(child)} onSave={save} onClose={onClose}>
      {present.map(({ role, parent }) => (
        <Field key={role} label={`${t(`relation.${role}`)} · ${fullName(parent)}`}>
          <Select
            className="w-full"
            label={t(`relation.${role}`)}
            value={relations[role] ?? ''}
            onChange={(value) => setRelations((r) => ({ ...r, [role]: (value || null) as ChildRelation | null }))}
            options={(['', 'adopted', 'foster', 'step'] as const).map((value) => ({
              value,
              label: t(`parentRelation.${value || 'birth'}`)
            }))}
          />
        </Field>
      ))}
    </RecordDialog>
  )
}
