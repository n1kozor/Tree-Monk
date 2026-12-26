import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { needsValue, OPERATORS, withField } from '@shared/queryRules'
import type { QueryField, QueryRule } from '@shared/types'
import { SuggestInput } from '@/components/common/SuggestInput'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import type { SuggestKind } from '@/lib/suggestions'

const SUGGESTS: Partial<Record<QueryField, SuggestKind>> = {
  surname: 'surname',
  givenName: 'given',
  patronymic: 'patronymic',
  birthPlace: 'place',
  deathPlace: 'place',
  occupation: 'occupation'
}

/** One rule: a field, what is asked about it, and what it is compared with. */
export function RuleRow({
  rule,
  fields,
  onChange,
  onRemove
}: {
  rule: QueryRule
  /** Those there is something to ask about. */
  fields: readonly QueryField[]
  onChange: (rule: QueryRule) => void
  onRemove?: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const { field, operator, value } = rule
  const suggests = SUGGESTS[field]
  // A query saved long ago may ask what is no longer on offer.
  const operators = OPERATORS[field].includes(operator) ? OPERATORS[field] : [operator, ...OPERATORS[field]]
  const setValue = (next: string): void => onChange({ ...rule, value: next })
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        className="w-52"
        label={t('query.field')}
        value={field}
        onChange={(next) => onChange(withField(rule, next))}
        options={fields.map((f) => ({ value: f, label: t(`query.fields.${f}`) }))}
      />
      <Select
        className="w-44"
        label={t('query.condition')}
        value={operator}
        onChange={(next) => onChange({ ...rule, operator: next })}
        options={operators.map((o) => ({ value: o, label: t(`query.ops.${o}`) }))}
      />
      {needsValue(operator) &&
        (field === 'sex' ? (
          <Select
            className="w-44"
            label={t('query.valuePlaceholder')}
            value={value.toUpperCase()}
            onChange={setValue}
            options={[
              { value: 'M', label: t('person.male') },
              { value: 'F', label: t('person.female') },
              { value: 'U', label: t('common.unknown') }
            ]}
          />
        ) : suggests ? (
          <SuggestInput
            wrapperClassName="min-w-44 max-w-xs flex-1"
            from={suggests}
            value={value}
            onValueChange={setValue}
            aria-label={t('query.valuePlaceholder')}
            placeholder={t('query.valuePlaceholder')}
          />
        ) : field === 'fsId' ? (
          <Input
            className="w-44"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label={t('query.valuePlaceholder')}
            placeholder="LZ1B-2CD"
          />
        ) : (
          <Input
            className="w-28 tabular-nums"
            inputMode="numeric"
            maxLength={4}
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
            aria-label={t('query.year')}
            placeholder={t('query.year')}
          />
        ))}
      {onRemove && (
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground"
          title={t('query.removeRule')}
          aria-label={t('query.removeRule')}
          onClick={onRemove}
        >
          <X />
        </Button>
      )}
    </div>
  )
}
