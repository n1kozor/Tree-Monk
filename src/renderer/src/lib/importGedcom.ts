import { toast } from 'sonner'
import type { TFunction } from 'i18next'
import { isWeb } from '@/lib/demo'
import { useAppStore } from '@/store/useAppStore'
import type { GedcomImportResult } from '@shared/types'
import { confirmGedcomEncoding } from './gedcomEncodingPrompt'
import { runPlaceStandardization } from './standardizePlaces'

/**
 * Reads in a GEDCOM file: the one way for it, wherever it is started from. A
 * persistent "Importing…" toast keeps a big file (parsed and inserted synchronously
 * in the main process) from looking like a frozen app; what came of it is shown in a
 * dialog. Photos the file only links to are fetched in the background afterwards, and
 * the spellings of its places brought together.
 *
 * Two steps: the picked file is first sniffed for its character set. A legacy
 * file (ANSEL — GenoPro, PAF … —, a Windows/DOS code page) gets a preview of
 * its accented names to confirm or correct the encoding before anything is
 * written; UTF-8 / plain ASCII files import straight away.
 */
export async function importGedcom(t: TFunction): Promise<void> {
  const result = await read(t)
  if (!result) return
  const { setGedcomSummary, refreshAll } = useAppStore.getState()
  setGedcomSummary(result)
  await refreshAll()
  void window.api.media.downloadRemote()
  // The browser version has no place search.
  if (!isWeb()) await runPlaceStandardization(t, refreshAll, true)
}

/** Null if no file was chosen, or it could not be read. */
async function read(t: TFunction): Promise<GedcomImportResult | null> {
  let info
  try {
    info = await window.api.gedcom.inspect()
  } catch {
    toast.error(t('gedcom.importError'))
    return null
  }
  if (!info) return null
  let encoding = info.encoding
  if (!info.confident) {
    const chosen = await confirmGedcomEncoding(info)
    if (!chosen) {
      void window.api.gedcom.discardInspected(info.token)
      return null
    }
    encoding = chosen
  }
  const id = toast.loading(t('gedcom.importing'), { description: t('gedcom.importingHint') })
  try {
    const result = await window.api.gedcom.importInspected(info.token, encoding)
    toast.dismiss(id)
    return result
  } catch {
    toast.error(t('gedcom.importError'), { id })
    return null
  }
}
