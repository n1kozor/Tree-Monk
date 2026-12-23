import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import i18n from '@/i18n'
import { givenWithPatronymic } from '@shared/personName'

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

/**
 * Orders a name per the active UI language: Hungarian puts the family name
 * FIRST (`Vezeték Keresztnév`), every other language keeps `Given Surname`.
 */
export function formatName(given?: string | null, surname?: string | null, patronymic?: string | null): string {
  // The patronymic (отчество) always follows the given name: "Иван Петрович".
  const g = givenWithPatronymic(given, patronymic)
  const s = (surname ?? '').trim()
  // Empty → return '' so callers can fall back to a pre-built combined name.
  if (!g && !s) return ''
  if (!g) return s
  if (!s) return g
  return i18n.language === 'hu' ? `${s} ${g}` : `${g} ${s}`
}

/** A number the way the chosen language writes it. */
export const formatNumber = (n: number, digits = 0): string =>
  n.toLocaleString(i18n.language, { maximumFractionDigits: digits })

/** A word out of a list of words, set where a heading or a label begins. */
export const sentenceCase = (text: string, lang: string): string =>
  text.charAt(0).toLocaleUpperCase(lang) + text.slice(1)

/** Extracts a 4-digit year from a free-form date string. */
export function yearOf(date?: string | null): string {
  if (!date) return ''
  const m = date.match(/\d{4}/)
  return m ? m[0] : ''
}

/** "1820–1890", "1820–?" of somebody dead, "* 1959" of the living, "† 1890", or
 *  nothing. A christening stands in for a birth that is not known. */
export function lifeYears(p: {
  birthDate: string | null
  christeningDate?: string | null
  deathDate: string | null
  deceased?: boolean
}): string {
  const birth = yearOf(p.birthDate) || yearOf(p.christeningDate)
  const death = yearOf(p.deathDate)
  if (!birth) return death ? `†\u00a0${death}` : p.deceased || p.deathDate ? '†' : ''
  return p.deceased || p.deathDate ? `${birth}–${death || '?'}` : `*\u00a0${birth}`
}

export function fullName(p: { givenName: string; surname: string; patronymic?: string | null }): string {
  return formatName(p.givenName, p.surname, p.patronymic) || '—'
}

export function initials(p: { givenName: string; surname: string }): string {
  const a = p.givenName?.[0] ?? ''
  const b = p.surname?.[0] ?? ''
  return (a + b).toUpperCase() || '?'
}
