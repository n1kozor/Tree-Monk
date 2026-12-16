import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileText, Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { GEDCOM_ENCODINGS, type GedcomEncoding } from '@shared/gedcomEncodings'
import { gedcomEncodingLabel, settleGedcomEncoding, useGedcomEncodingPrompt } from '@/lib/gedcomEncodingPrompt'

/**
 * Character-set check for a legacy GEDCOM (ANSEL, a Windows/DOS code page …):
 * shows the file's accented names as they would be imported with the detected
 * encoding, and lets the user pick another one — the preview follows live.
 * Mounted once (App); driven by lib/gedcomEncodingPrompt.
 */
export function GedcomEncodingDialog(): JSX.Element | null {
  const { t } = useTranslation()
  const pending = useGedcomEncodingPrompt((s) => s.pending)
  const [enc, setEnc] = useState<GedcomEncoding>('utf-8')
  const [samples, setSamples] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const req = useRef(0)

  useEffect(() => {
    if (!pending) return
    setEnc(pending.encoding)
    setSamples(pending.samples)
    setLoading(false)
  }, [pending])

  if (!pending) return null

  const choose = async (next: GedcomEncoding): Promise<void> => {
    setEnc(next)
    const mine = ++req.current
    setLoading(true)
    try {
      const s = await window.api.gedcom.inspectSamples(pending.token, next)
      if (mine === req.current) setSamples(s)
    } finally {
      if (mine === req.current) setLoading(false)
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && settleGedcomEncoding(null)}>
      <DialogContent className="max-w-lg" data-testid="gedcom-encoding-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-8">
            <FileText className="h-5 w-5 shrink-0 text-primary" />
            <span>{t('gedcomEnc.title')}</span>
          </DialogTitle>
        </DialogHeader>

        <p className="text-sm text-muted-foreground">{t('gedcomEnc.intro', { file: pending.fileName })}</p>

        <label className="block space-y-1.5 text-sm font-medium">
          <span>{t('gedcomEnc.encoding')}</span>
          <select
            data-testid="gedcom-encoding-select"
            className="h-10 w-full rounded-lg border border-input bg-background px-2 text-sm"
            value={enc}
            onChange={(e) => void choose(e.target.value as GedcomEncoding)}
          >
            {GEDCOM_ENCODINGS.map((e) => (
              <option key={e} value={e}>
                {gedcomEncodingLabel(t, e)}
                {e === pending.encoding ? ` (${t('gedcomEnc.detected')})` : ''}
              </option>
            ))}
          </select>
          {pending.declared && (
            <span className="block text-xs font-normal text-muted-foreground">
              {t('gedcomEnc.declared', { value: pending.declared })}
            </span>
          )}
        </label>

        <section className="space-y-1.5">
          <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('gedcomEnc.samples')}
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          </h4>
          {samples.length > 0 ? (
            <ul data-testid="gedcom-encoding-samples" className="space-y-1 rounded-lg border border-border bg-muted/30 p-3 text-sm">
              {samples.map((s) => (
                <li key={s} className="truncate">
                  {s}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
              {t('gedcomEnc.noSamples')}
            </p>
          )}
        </section>

        <p className="text-xs leading-relaxed text-muted-foreground">{t('gedcomEnc.hint')}</p>

        <DialogFooter>
          <Button variant="outline" onClick={() => settleGedcomEncoding(null)}>
            {t('common.cancel')}
          </Button>
          <Button data-testid="gedcom-encoding-import" onClick={() => settleGedcomEncoding(enc)}>
            {t('gedcomEnc.import')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
