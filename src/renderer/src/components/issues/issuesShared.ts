import type { TFunction } from 'i18next'
import { Briefcase, Church, MapPin, SpellCheck, Type, type LucideIcon } from 'lucide-react'
import type { SanityIssue, SanitySeverity, ValueKind } from '@shared/types'
import type { Tone } from '@/components/ui/icon-tile'

/** Every kind of value that can be unified, in the order of the menu. */
export const VALUE_KINDS: readonly ValueKind[] = ['surname', 'givenName', 'religion', 'occupation', 'place']

export const KIND_ICON: Record<ValueKind, LucideIcon> = {
  surname: SpellCheck,
  givenName: Type,
  religion: Church,
  occupation: Briefcase,
  place: MapPin
}

/** Worst first. */
export const SEVERITIES: readonly { id: SanitySeverity; tone: Tone; dot: string }[] = [
  { id: 'high', tone: 'danger', dot: 'bg-destructive' },
  { id: 'medium', tone: 'time', dot: 'bg-amber-500' },
  { id: 'low', tone: 'quiet', dot: 'bg-muted-foreground/50' }
]

export interface RuleGroup {
  rule: string
  severity: (typeof SEVERITIES)[number]
  issues: SanityIssue[]
}

/** The issues by what is wrong: the grave ones first, then the frequent ones. */
export function byRule(issues: readonly SanityIssue[]): RuleGroup[] {
  const groups = new Map<string, SanityIssue[]>()
  for (const issue of issues) {
    const group = groups.get(issue.rule)
    if (group) group.push(issue)
    else groups.set(issue.rule, [issue])
  }
  const rank = (g: RuleGroup): number => SEVERITIES.indexOf(g.severity)
  return [...groups]
    .map(([rule, list]) => ({
      rule,
      issues: list,
      severity: SEVERITIES.find((s) => list.some((i) => i.severity === s.id)) ?? SEVERITIES[0]
    }))
    .sort((a, b) => rank(a) - rank(b) || b.issues.length - a.issues.length)
}

/** „a”, „b” +3: values in the quotation marks of the language. */
export function quoteList(t: TFunction, values: readonly string[], max = 4): string {
  const shown = values.slice(0, max).map((v) => t('issues.q', { v }))
  const more = values.length - shown.length
  return shown.join(', ') + (more > 0 ? ` +${more}` : '')
}
