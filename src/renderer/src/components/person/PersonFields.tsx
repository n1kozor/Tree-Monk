import { useTranslation } from 'react-i18next'
import { SuggestInput } from '@/components/common/SuggestInput'
import { Field } from '@/components/ui/label'
import { Segmented } from '@/components/ui/segmented'
import type { Sex } from '@shared/types'

/** Which of the names comes first, as the language writes them. */
export const nameOrder = (language: string): readonly ('surname' | 'given')[] =>
  language.startsWith('hu') ? ['surname', 'given'] : ['given', 'surname']

/** Family name and given names side by side; the tree's own names are suggested. */
export function NameFields({
  given,
  surname,
  onGiven,
  onSurname,
  autoFocus
}: {
  given: string
  surname: string
  onGiven: (value: string) => void
  onSurname: (value: string) => void
  /** Begin in the first one that is still empty. */
  autoFocus?: boolean
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const order = nameOrder(i18n.language)
  const begin = order.find((name) => !(name === 'surname' ? surname : given)) ?? order[0]
  return (
    <div className="grid grid-cols-2 gap-3">
      {order.map((name) => {
        const family = name === 'surname'
        const label = t(family ? 'person.surname' : 'person.givenName')
        return (
          <Field key={name} label={label}>
            <SuggestInput
              from={name}
              lastWord={!family}
              autoFocus={autoFocus && name === begin}
              aria-label={label}
              value={family ? surname : given}
              onValueChange={family ? onSurname : onGiven}
              data-testid={`name-${name}`}
            />
          </Field>
        )
      })}
    </div>
  )
}

export function SexField({ value, onChange }: { value: Sex; onChange: (sex: Sex) => void }): JSX.Element {
  const { t } = useTranslation()
  return (
    <Field label={t('person.sex')} className="min-w-max">
      <Segmented
        fill
        aria-label={t('person.sex')}
        value={value}
        onChange={onChange}
        options={[
          { value: 'M', label: t('person.male') },
          { value: 'F', label: t('person.female') },
          { value: 'U', label: t('common.unknown') }
        ]}
      />
    </Field>
  )
}
