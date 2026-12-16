import { toast } from 'sonner'
import type { TFunction } from 'i18next'
import type { GedcomImportResult } from '@shared/types'
import { confirmGedcomEncoding, gedcomEncodingLabel } from './gedcomEncodingPrompt'

/**
 * Runs a GEDCOM import with a persistent "Importing…" toast so a big file (the
 * parse + insert runs synchronously in the main process and can take a while)
 * never looks like a frozen app. The renderer is a separate process, so the
 * spinner keeps animating while the main process works. Returns the result, or
 * null when the user cancelled the file picker / the import failed — the caller
 * does its own post-import work (refresh, media download, place standardization).
 *
 * Two steps: the picked file is first sniffed for its character set. A legacy
 * file (ANSEL — GenoPro, PAF … —, a Windows/DOS code page) gets a preview of
 * its accented names to confirm or correct the encoding before anything is
 * written; UTF-8 / plain ASCII files import straight away.
 */
export async function importGedcomWithToast(t: TFunction): Promise<GedcomImportResult | null> {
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
    const res = await window.api.gedcom.importInspected(info.token, encoding)
    if (!res) {
      toast.dismiss(id)
      return null
    }
    toast.success(
      t('gedcom.importedDetail', {
        created: res.peopleCreated ?? res.people,
        updated: res.peopleUpdated ?? 0,
        families: res.families
      }),
      {
        id,
        description:
          res.encoding && res.encoding !== 'utf-8'
            ? t('gedcomEnc.usedEncoding', { name: gedcomEncodingLabel(t, res.encoding) })
            : undefined
      }
    )
    return res
  } catch {
    toast.error(t('gedcom.importError'), { id })
    return null
  }
}
