import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, ChevronDown, Users } from 'lucide-react'
import type { ValueCount, ValueKind, ValueUsage } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ListRow } from '@/components/ui/list-row'
import { cn, fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { quoteList } from './issuesShared'

/** So many people are listed before "+N more". */
const PEOPLE = 60

/** The spelling that stays: one of those on offer, or (null) one typed in. */
export interface Target {
  offered: string | null
  own: string
}

export const spelling = ({ offered, own }: Target): string => (offered ?? own).trim()

/** Which spelling the others become. */
export function TargetPicker({
  options,
  dictionaryForm,
  value,
  onChange
}: {
  options: readonly string[]
  /** What a dictionary calls it, offered first when nobody uses that yet. */
  dictionaryForm: string | null
  value: Target
  onChange: (target: Target) => void
}): JSX.Element {
  const { t } = useTranslation()
  const offers = dictionaryForm && !options.includes(dictionaryForm) ? [dictionaryForm, ...options] : options
  const row = 'flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] hover:bg-foreground/[0.04]'
  return (
    <div role="radiogroup">
      {offers.map((offer) => (
        <label key={offer} className={row}>
          <input
            type="radio"
            checked={value.offered === offer}
            onChange={() => onChange({ ...value, offered: offer })}
            className="h-4 w-4 shrink-0 accent-primary"
          />
          <span className={cn('min-w-0 truncate', value.offered === offer && 'font-semibold')}>{offer}</span>
          {offer === dictionaryForm && offer !== options[0] && <Badge tone="brand">{t('issues.cleanup.dictForm')}</Badge>}
        </label>
      ))}
      <label className={cn(row, 'py-1')}>
        <input
          type="radio"
          checked={value.offered === null}
          onChange={() => onChange({ ...value, offered: null })}
          className="h-4 w-4 shrink-0 accent-primary"
        />
        <span className="shrink-0">{t('issues.cleanup.custom')}</span>
        <Input
          value={value.own}
          onFocus={() => value.offered !== null && onChange({ ...value, offered: null })}
          onChange={(e) => onChange({ offered: null, own: e.target.value })}
          placeholder={t('issues.cleanup.customPlaceholder')}
          spellCheck={false}
          className="h-8 text-[13px]"
        />
      </label>
    </div>
  )
}

/** What will be written, and into whose fields. */
export function UnifyPreview({
  kind,
  from,
  to,
  hint
}: {
  kind: ValueKind
  from: readonly ValueCount[]
  to: string
  /** What is still to do, as long as there is nothing to write. */
  hint: string
}): JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const values = from.map((v) => v.value)
  if (!to || !values.length)
    return <p className="rounded-xl bg-foreground/[0.04] px-4 py-3 text-[13px] text-muted-foreground">{hint}</p>
  return (
    <div className="rounded-xl bg-primary/[0.07] px-4 py-2.5 text-[13px]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-muted-foreground">{quoteList(t, values)}</span>
        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span className="font-semibold">{quoteList(t, [to])}</span>
        <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)} className="ml-auto">
          <Users />
          {t('issues.cleanup.whoTitle')}
          <ChevronDown className={cn('transition-transform', open && 'rotate-180')} />
        </Button>
      </div>
      {open && <Holders kind={kind} values={values} />}
    </div>
  )
}

/** Who has one of these values, and in which field. */
function Holders({ kind, values }: { kind: ValueKind; values: readonly string[] }): JSX.Element {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const selectPerson = useAppStore((s) => s.selectPerson)
  const [found, setFound] = useState<ValueUsage[] | null>(null)
  const key = JSON.stringify(values)
  useEffect(() => {
    let current = true
    window.api.values
      .usage(kind, JSON.parse(key) as string[])
      .then((rows) => current && setFound(rows))
      .catch(() => current && setFound([]))
    return () => {
      current = false
    }
  }, [kind, key])

  if (!found) return <p className="py-2 text-muted-foreground">{t('common.loading')}</p>
  const fieldsOf = new Map<string, Set<string>>()
  for (const { personId, field } of found)
    fieldsOf.set(personId, (fieldsOf.get(personId) ?? new Set()).add(t(`issues.field.${field}`)))
  if (!fieldsOf.size) return <p className="py-2 text-muted-foreground">{t('issues.cleanup.whoNone')}</p>
  return (
    <div className="-mx-2 mt-1 max-h-64 overflow-y-auto">
      <div className="grid sm:grid-cols-2">
        {[...fieldsOf].slice(0, PEOPLE).map(([id, fields]) => {
          const person = peopleById.get(id)
          return (
            <ListRow key={id} onClick={() => selectPerson(id)} className="gap-2.5 px-2 py-1">
              <PersonAvatar personId={id} name="" sex={person?.sex} className="h-7 w-7 shrink-0" />
              <span className="min-w-0 truncate">{person ? fullName(person) : '—'}</span>
              <span className="min-w-0 truncate text-xs text-muted-foreground">{[...fields].join(', ')}</span>
            </ListRow>
          )
        })}
      </div>
      {fieldsOf.size > PEOPLE && (
        <p className="px-2 py-1 text-xs text-muted-foreground">
          {t('issues.cleanup.whoMore', { count: fieldsOf.size - PEOPLE })}
        </p>
      )}
    </div>
  )
}
