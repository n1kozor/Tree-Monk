import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileText, Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, FadeOut } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { GEDCOM_ENCODINGS, type GedcomEncoding } from '@shared/gedcomEncodings'
import type { GedcomInspectResult } from '@shared/types'
import { gedcomEncodingLabel, settleGedcomEncoding, useGedcomEncodingPrompt } from '@/lib/gedcomEncodingPrompt'

/**
 * Character-set check for a legacy GEDCOM (ANSEL, a Windows/DOS code page …):
 * shows the file's accented names as they would be imported with the detected
 * encoding, and lets the user pick another one — the preview follows live.
 * Mounted once (App); driven by lib/gedcomEncodingPrompt.
 */
export function GedcomEncodingDialog(): JSX.Element {
  const pending = useGedcomEncodingPrompt((s) => s.pending)
  return <FadeOut>{pending && <EncodingDialog key={pending.token} pending={pending} />}</FadeOut>
}

function EncodingDialog({ pending }: { pending: GedcomInspectResult }): JSX.Element {
  const { t } = useTranslation()
  const [enc, setEnc] = useState(pending.encoding)
  const [samples, setSamples] = useState(pending.samples)
  const [loading, setLoading] = useState(false)
  const req = useRef(0)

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
        <DialogHeader
          icon={FileText}
          title={t('gedcomEnc.title')}
          note={t('gedcomEnc.intro', { file: pending.fileName })}
        />

        <Field
          label={t('gedcomEnc.encoding')}
          note={pending.declared && t('gedcomEnc.declared', { value: pending.declared })}
        >
          <Select
            className="w-full"
            label={t('gedcomEnc.encoding')}
            value={enc}
            onChange={(next) => void choose(next)}
            options={GEDCOM_ENCODINGS.map((value) => ({
              value,
              label:
                gedcomEncodingLabel(t, value) + (value === pending.encoding ? ` (${t('gedcomEnc.detected')})` : '')
            }))}
            data-testid="gedcom-encoding-select"
          />
        </Field>

        <Field
          label={
            <span className="flex items-center gap-2">
              {t('gedcomEnc.samples')}
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            </span>
          }
        >
          <div className="rounded-xl border border-border bg-card p-3 text-[13px] leading-6">
            {samples.length > 0 ? (
              <ul data-testid="gedcom-encoding-samples">
                {samples.map((s) => (
                  <li key={s} className="truncate">
                    {s}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">{t('gedcomEnc.noSamples')}</p>
            )}
          </div>
        </Field>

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
