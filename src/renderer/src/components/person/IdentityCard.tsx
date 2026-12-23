import { useState } from 'react'
import { IdCard } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SuggestInput } from '@/components/common/SuggestInput'
import { GivenNamesEditor } from '@/components/person/GivenNamesEditor'
import { nameOrder, SexField } from '@/components/person/PersonFields'
import { AddButton } from '@/components/ui/add-button'
import { SectionCard } from '@/components/ui/card'
import { Check } from '@/components/ui/check'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import type { PersonRecord } from '@/hooks/usePersonRecord'
import { religionOptions } from '@/lib/religions'
import { cn } from '@/lib/utils'

type TextField = 'surname' | 'patronymic' | 'callName' | 'religion' | 'namePrefix' | 'nameSuffix'

/** Who somebody is: names, sex, religion. */
export function IdentityCard({ record }: { record: PersonRecord }): JSX.Element {
  const { t, i18n } = useTranslation()
  const { person, type, save } = record
  const [allNames, setAllNames] = useState(false)
  const rare = allNames || !!person.namePrefix || !!person.nameSuffix
  // A Russian name is not whole without it.
  const patronymic = allNames || !!person.patronymic || i18n.language.startsWith('ru')

  const text = (field: TextField): { value: string; onValueChange: (value: string) => void; onBlur: () => void } => ({
    value: person[field] ?? '',
    onValueChange: (value) => type({ [field]: value }),
    onBlur: () => void save()
  })
  const affix = (field: 'namePrefix' | 'nameSuffix', placeholder: string): JSX.Element => {
    const { onValueChange, ...input } = text(field)
    return (
      <Field label={t(`person.${field}`)}>
        <Input {...input} placeholder={placeholder} onChange={(e) => onValueChange(e.target.value)} />
      </Field>
    )
  }

  return (
    <SectionCard icon={IdCard} title={t('person.identity')} bodyClassName="space-y-4">
      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        {nameOrder(i18n.language).map((name) =>
          name === 'surname' ? (
            <Field key={name} label={t('person.surname')}>
              <SuggestInput from="surname" aria-label={t('person.surname')} {...text('surname')} />
            </Field>
          ) : (
            <Field key={name} label={t('person.givenName')}>
              <GivenNamesEditor value={person.givenName} onCommit={(givenName) => void save({ givenName })} />
            </Field>
          )
        )}
        {patronymic && (
          <Field label={t('person.patronymic')}>
            <SuggestInput
              from="patronymic"
              placeholder={t('person.patronymicHint')}
              data-testid="person-patronymic"
              {...text('patronymic')}
            />
          </Field>
        )}
        <Field label={t('person.callName')}>
          <SuggestInput from="given" placeholder={t('person.callNameHint')} {...text('callName')} />
        </Field>
        {rare && affix('namePrefix', 'Dr.')}
        {rare && affix('nameSuffix', 'Jr.')}
        {!(rare && patronymic) && (
          <AddButton
            onClick={() => setAllNames(true)}
            title={[t('person.patronymic'), t('person.namePrefix'), t('person.nameSuffix')].join(', ')}
            className={cn('justify-self-start self-end', patronymic && 'col-span-2')}
          >
            {t('person.moreNameFields')}
          </AddButton>
        )}
        {/* Beside each other where the three words fit into a half, else one below the other. */}
        <div className="col-span-2 flex flex-wrap gap-x-4 gap-y-3 [&>*]:flex-[1_1_calc(50%-0.5rem)]">
          <SexField value={person.sex} onChange={(sex) => void save({ sex })} />
          <Field label={t('person.religion')}>
            <SuggestInput from={religionOptions(i18n.language)} {...text('religion')} />
          </Field>
        </div>
      </div>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-1">
        <Check
          label={t('person.illegitimate')}
          checked={!!person.illegitimate}
          onChange={(illegitimate) => void save({ illegitimate })}
        />
        <Check
          label={t('person.private')}
          note={person.isPrivate && t('person.privateHint')}
          checked={!!person.isPrivate}
          onChange={(isPrivate) => void save({ isPrivate })}
        />
      </div>
    </SectionCard>
  )
}
