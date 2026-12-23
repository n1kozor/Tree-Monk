import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SlidersHorizontal, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FieldButton } from '@/components/ui/field-button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

/*
 * The filters of a list. What people reach for all the time stands in the
 * toolbar itself; the rest is behind one button, and what is set there shows as
 * chips under the toolbar. So a list is never filtered without saying so.
 */

/** Holds the <FilterSection>s; the button says how many of them are in use. */
export function FilterPopover({
  count,
  onClear,
  children
}: {
  count: number
  onClear: () => void
  children: ReactNode
}): JSX.Element {
  const { t } = useTranslation()
  return (
    <Popover>
      <PopoverTrigger asChild>
        <FieldButton icon={<SlidersHorizontal />} chosen={count > 0} data-testid="filters">
          {t('people.filters')}
          {count > 0 && ` (${count})`}
        </FieldButton>
      </PopoverTrigger>
      <PopoverContent className="w-80 divide-y divide-border/60">
        {children}
        {count > 0 && (
          <div className="p-2">
            <Button variant="ghost" size="sm" className="w-full" onClick={onClear}>
              {t('people.clear')}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

export function FilterSection({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section aria-label={title} className="space-y-2 p-4">
      <h3 className="text-xs font-semibold text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}

/** The list with `item` in it or without it. */
export const toggled = <T,>(list: readonly T[], item: T, on: boolean): T[] =>
  on ? [...list, item] : list.filter((i) => i !== item)

/** From this year to that one; either may stay open. */
export function YearRange({
  from,
  to,
  onChange,
  fromLabel,
  toLabel
}: {
  from: string
  to: string
  onChange: (range: { from: string; to: string }) => void
  fromLabel: string
  toLabel: string
}): JSX.Element {
  const { t } = useTranslation()
  const field = (value: string, label: string, set: (value: string) => void): JSX.Element => (
    <Input
      inputMode="numeric"
      maxLength={4}
      value={value}
      onChange={(e) => set(e.target.value.replace(/\D/g, ''))}
      placeholder={t('people.anyYear')}
      aria-label={label}
      title={label}
      className="tabular-nums"
    />
  )
  return (
    <div className="flex items-center gap-2">
      {field(from, fromLabel, (value) => onChange({ from: value, to }))}
      <span className="text-muted-foreground">–</span>
      {field(to, toLabel, (value) => onChange({ from, to: value }))}
    </div>
  )
}

export interface FilterChip {
  key: string
  label: string
  onRemove: () => void
}

/** What the popover is set to, each with a cross that takes it back. */
export function FilterChips({ chips, onClear }: { chips: readonly FilterChip[]; onClear: () => void }): JSX.Element | null {
  const { t } = useTranslation()
  if (!chips.length) return null
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chips.map(({ key, label, onRemove }) => (
        <span
          key={key}
          className="tm-chosen inline-flex h-7 items-center gap-1 rounded-lg pl-2.5 pr-1 text-xs font-medium"
        >
          {label}
          <button
            type="button"
            onClick={onRemove}
            title={t('people.clearOne', { filter: label })}
            aria-label={t('people.clearOne', { filter: label })}
            className="grid h-5 w-5 place-items-center rounded-md hover:bg-primary/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      ))}
      {chips.length > 1 && (
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground" onClick={onClear}>
          {t('people.clear')}
        </Button>
      )}
    </div>
  )
}
