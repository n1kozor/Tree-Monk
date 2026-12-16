import { create } from 'zustand'
import type { TFunction } from 'i18next'
import type { GedcomEncoding } from '@shared/gedcomEncodings'
import type { GedcomInspectResult } from '@shared/types'

/**
 * The character-set confirmation of a legacy GEDCOM (ANSEL, a Windows/DOS code
 * page …). importGedcomWithToast() awaits confirmGedcomEncoding(); the globally
 * mounted <GedcomEncodingDialog/> shows the preview and settles the promise.
 */
interface PromptState {
  pending: GedcomInspectResult | null
  resolve: ((enc: GedcomEncoding | null) => void) | null
}

export const useGedcomEncodingPrompt = create<PromptState>(() => ({ pending: null, resolve: null }))

/** Resolves with the encoding the user confirmed, or null when cancelled. */
export function confirmGedcomEncoding(info: GedcomInspectResult): Promise<GedcomEncoding | null> {
  return new Promise((resolve) => {
    useGedcomEncodingPrompt.getState().resolve?.(null) // a newer pick supersedes an open prompt
    useGedcomEncodingPrompt.setState({ pending: info, resolve })
  })
}

export function settleGedcomEncoding(enc: GedcomEncoding | null): void {
  const { resolve } = useGedcomEncodingPrompt.getState()
  useGedcomEncodingPrompt.setState({ pending: null, resolve: null })
  resolve?.(enc)
}

const NAME: Record<GedcomEncoding, string> = {
  'utf-8': 'UTF-8',
  ansel: 'ANSEL',
  'windows-1250': 'Windows-1250',
  'windows-1252': 'Windows-1252',
  'windows-1251': 'Windows-1251',
  'iso-8859-2': 'ISO-8859-2',
  cp852: 'DOS 852',
  cp850: 'DOS 850',
  cp437: 'DOS 437',
  cp866: 'DOS 866',
  macintosh: 'Mac Roman',
  'utf-16le': 'UTF-16 LE',
  'utf-16be': 'UTF-16 BE',
  'ansel-utf8': 'ANSEL'
}

const HINT: Partial<Record<GedcomEncoding, string>> = {
  ansel: 'gedcomEnc.h_ansel',
  'windows-1250': 'gedcomEnc.h_central',
  'windows-1252': 'gedcomEnc.h_western',
  'windows-1251': 'gedcomEnc.h_cyrillic',
  'iso-8859-2': 'gedcomEnc.h_central',
  cp852: 'gedcomEnc.h_central',
  cp850: 'gedcomEnc.h_western',
  cp437: 'gedcomEnc.h_us',
  cp866: 'gedcomEnc.h_cyrillic',
  'utf-16le': 'gedcomEnc.h_unicode',
  'utf-16be': 'gedcomEnc.h_unicode',
  'ansel-utf8': 'gedcomEnc.h_anselUtf8'
}

/** "Windows-1250 – Central European", "ANSEL – GEDCOM 5.5 …". */
export function gedcomEncodingLabel(t: TFunction, enc: GedcomEncoding): string {
  const hint = HINT[enc]
  return hint ? `${NAME[enc]} – ${t(hint)}` : NAME[enc]
}
