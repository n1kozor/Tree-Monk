import { Briefcase, Church, MapPin, SpellCheck, Type, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ValueField, ValueKind } from '@shared/types'

/** Every field kind the cleanup wizard handles, in menu order. */
export const VALUE_KINDS: ValueKind[] = ['surname', 'givenName', 'religion', 'occupation', 'place']

export const KIND_ICON: Record<ValueKind, LucideIcon> = {
  surname: SpellCheck,
  givenName: Type,
  religion: Church,
  occupation: Briefcase,
  place: MapPin
}

/** Translation key of the field a value was found in (usage preview). */
export const fieldKey = (f: ValueField): string => `issues.field.${f}`

export type Tone = 'danger' | 'warn' | 'accent' | 'ok'

export const TONE_BADGE: Record<Tone, string> = {
  danger: 'bg-destructive/15 text-destructive',
  warn: 'bg-amber-500/15 text-amber-600 dark:text-amber-500',
  accent: 'bg-primary/15 text-primary',
  ok: 'bg-secondary text-muted-foreground'
}

/** Small rounded count badge. */
export function CountBadge({ count, tone }: { count: number | null; tone: Tone }): JSX.Element | null {
  if (count == null) return null
  return (
    <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums', TONE_BADGE[tone])}>
      {count}
    </span>
  )
}

/** Centered empty / success state. */
export function Empty({ icon, title, text }: { icon: JSX.Element; title?: string; text: string }): JSX.Element {
  return (
    <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 p-8 text-center">
      {icon}
      {title && <p className="text-sm font-semibold">{title}</p>}
      <p className="max-w-md text-sm text-muted-foreground">{text}</p>
    </div>
  )
}

/** „a”, „b” +3 — the values of a unification, quoted the UI language's way
 *  (`q` wraps one value, from the `issues.q` translation). */
export function quoteList(values: string[], q: (v: string) => string, max = 4): string {
  const shown = values.slice(0, max).map(q)
  const more = values.length - shown.length
  return more > 0 ? `${shown.join(', ')} +${more}` : shown.join(', ')
}
