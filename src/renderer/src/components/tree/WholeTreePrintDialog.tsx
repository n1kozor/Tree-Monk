import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Printer } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import type { WholeLayout } from '@/lib/wholeTree'
import type { wholeTreeSvg } from '@/lib/wholeTreeSvg'
import { MAX_PDF_PAGE_MM, MIN_PAGE_WIDTH_MM, plotterSizeProblem } from '@shared/treeExportSize'

/** One pixel of the drawing on paper, in its original size. */
const MM_PER_PX = 25.4 / 96
/** Sheets of a tiled PDF, lying. */
const SHEETS = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] } as const
type Paper = keyof typeof SHEETS
const OVERLAP_MM = 8
/** Usual widths of paper rolls. */
const ROLLS = [594, 841, 914, 1067]

const sheetsAlong = (mm: number, sheet: number): number =>
  Math.max(1, Math.ceil((mm - sheet) / (sheet - OVERLAP_MM)) + 1)

/** Saves the whole tree for a print shop, or as sheets to be glued together. */
export function WholeTreePrintDialog({
  open,
  onOpenChange,
  layout,
  artwork,
  title,
  onTitleChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Null while the drawing is not ready. */
  layout: WholeLayout | null
  artwork: ReturnType<typeof wholeTreeSvg> | null
  title: string
  onTitleChange: (title: string) => void
}): JSX.Element {
  const { t } = useTranslation()
  const [format, setFormat] = useState<'pdf' | 'svg'>('pdf')
  const [pages, setPages] = useState<'single' | 'tiled'>('single')
  const [paper, setPaper] = useState<Paper>('A3')
  const [widthMm, setWidthMm] = useState(914)
  const [busy, setBusy] = useState(false)

  const onePage = format === 'svg' || pages === 'single'
  // One rule for the dialog and the exporter: SVG has no upper size limit, only PDF pages do.
  const sizeProblem = layout && onePage ? plotterSizeProblem(layout.width, layout.height, widthMm, format) : null
  const height = layout ? (widthMm * layout.height) / layout.width : 0
  const namePt = layout && artwork ? (((artwork.minNameSize * widthMm) / layout.width) * 72) / 25.4 : 0
  const [sheetWidth, sheetHeight] = SHEETS[paper]
  const cols = layout ? sheetsAlong(layout.width * MM_PER_PX, sheetWidth) : 1
  const rows = layout ? sheetsAlong(layout.height * MM_PER_PX, sheetHeight) : 1

  const save = async (): Promise<void> => {
    if (!layout || !artwork) return
    setBusy(true)
    try {
      const result = await window.api.tree.exportImage({
        width: layout.width,
        height: layout.height,
        pieces: artwork.pieces,
        defs: artwork.defs,
        background: '#ffffff',
        format,
        pdfLayout: pages,
        pageWidthMm: onePage ? widthMm : undefined,
        paper,
        orientation: 'landscape',
        overlapMm: OVERLAP_MM,
        cropMarks: true,
        fileName: 'TreeMonk-complete-family-tree'
      })
      if (result) toast.success(t('export.done', { pages: result.pages, path: result.path }))
    } catch (error) {
      toast.error(t('export.failed', { error: String(error) }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-w-xl">
        <DialogHeader icon={Printer} title={t('whole.print')} note={t('whole.printHint')} />

        <Field label={t('export.titleField')}>
          <Input
            aria-label={t('export.titleField')}
            data-testid="whole-title"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder={t('whole.name')}
            maxLength={160}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('export.format')}>
            <Select
              className="w-full"
              label={t('export.format')}
              value={format}
              onChange={setFormat}
              options={[
                { value: 'pdf', label: 'PDF' },
                { value: 'svg', label: 'SVG' }
              ]}
              data-testid="whole-format"
            />
          </Field>
          <Field label={t('export.pdfLayout')}>
            <Select
              className="w-full"
              label={t('export.pdfLayout')}
              disabled={format === 'svg'}
              value={pages}
              onChange={setPages}
              options={[
                { value: 'single', label: t('whole.plotter') },
                { value: 'tiled', label: t('export.tiled') }
              ]}
              data-testid="whole-page-mode"
            />
          </Field>
        </div>

        {onePage ? (
          <div className="space-y-3">
            <Field label={t('whole.width')}>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  aria-label={t('whole.width')}
                  data-testid="whole-width"
                  type="number"
                  min={MIN_PAGE_WIDTH_MM}
                  max={format === 'pdf' ? MAX_PDF_PAGE_MM : undefined}
                  value={widthMm}
                  onChange={(e) => setWidthMm(Number(e.target.value))}
                  className="w-28"
                />
                {ROLLS.map((width) => (
                  <Button key={width} variant="outline" size="sm" onClick={() => setWidthMm(width)}>
                    {width} mm
                  </Button>
                ))}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!layout}
                  onClick={() => setWidthMm(Math.round(layout!.width * MM_PER_PX))}
                >
                  {t('whole.natural')}
                </Button>
              </div>
            </Field>
            <p className="text-[13px] tabular-nums">
              <span data-testid="whole-dimensions">
                {t('export.estSize', { w: Math.round(widthMm), h: Math.round(height) })}
              </span>
              <span className="text-muted-foreground"> · {t('whole.textSize', { size: namePt.toFixed(1) })}</span>
            </p>
            {sizeProblem ? (
              <p role="alert" data-testid="whole-size-problem" className="text-xs text-destructive">
                {t(sizeProblem === 'pdfTooLarge' ? 'whole.pageLimit' : 'whole.widthMin')}
              </p>
            ) : (
              namePt < 8 && <p className="text-xs text-amber-700 dark:text-amber-400">{t('whole.smallText')}</p>
            )}
          </div>
        ) : (
          <Field label={t('export.paper')} note={t('whole.tiledHint')}>
            <div className="flex items-center gap-3">
              <Select
                className="w-28"
                label={t('export.paper')}
                value={paper}
                onChange={setPaper}
                options={(Object.keys(SHEETS) as Paper[]).map((value) => ({ value, label: value }))}
                data-testid="whole-paper"
              />
              <span data-testid="whole-tiles" className="text-[13px] tabular-nums">
                {t('export.estTiles', { pages: cols * rows, cols, rows })}
              </span>
            </div>
          </Field>
        )}

        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button data-testid="whole-export" disabled={!artwork || !!sizeProblem} busy={busy} onClick={() => void save()}>
            {t('export.action')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
