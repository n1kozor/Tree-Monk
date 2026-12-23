import type { TFunction } from 'i18next'
import { eventTypeName } from '@/lib/eventType'

/** What a source can be about, as GEDCOM calls it. */
export const CITED_FACTS = ['BIRT', 'CHR', 'MARR', 'DEAT', 'BURI', 'RESI', 'CENS', 'OCCU', 'IMMI', 'NATU', 'DIV']

/** Its name; of a kind only another program knows, whatever that program wrote. */
export const citedFactName = (t: TFunction, tag: string): string =>
  t(`person.srcEventTags.${tag.toUpperCase()}`, { defaultValue: '' }) || eventTypeName(t, tag)

/** How far a source can be trusted. */
export const QUALITIES = ['primary', 'secondary', 'questionable'] as const

/** GEDCOM files say it with a number. */
const NUMBERS: Record<string, string> = { 3: 'primary', 2: 'secondary', 1: 'questionable', 0: 'questionable' }

export const qualityOf = (stored: string | null | undefined): string => NUMBERS[stored ?? ''] ?? stored ?? ''

export const qualityName = (t: TFunction, stored: string): string =>
  t(`person.quality_${qualityOf(stored)}`, { defaultValue: stored })
