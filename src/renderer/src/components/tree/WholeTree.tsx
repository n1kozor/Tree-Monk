import { memo, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useAppStore } from '@/store/useAppStore'
import { PanZoom } from './PanZoom'
import { browserTextMeasure } from '@/lib/familyTemplates'
import { loadTemplateFont, TEMPLATE_FONTS, type LoadedTemplateFont, type TemplateFontId } from '@/lib/templateFonts'
import { wholeTreeSvg } from '@/lib/wholeTreeSvg'
import type { WholeLayout } from '@/lib/wholeTree'
import { fullName } from '@/lib/utils'
import { MAX_PDF_PAGE_MM, MIN_PAGE_WIDTH_MM, plotterSizeProblem } from '@shared/treeExportSize'

const Artwork = memo(function Artwork({ svg, onPerson }: { svg: string; onPerson: (id: string) => void }): JSX.Element {
  return <div data-testid="whole-art" onDoubleClick={event => {
    const id = (event.target as Element).closest('[data-person]')?.getAttribute('data-person')
    if (id) { event.stopPropagation(); onPerson(id) }
  }} dangerouslySetInnerHTML={{ __html: svg }} />
})

export function WholeTree({ exportOpen, onExportOpenChange }: { exportOpen: boolean; onExportOpenChange: (open: boolean) => void }): JSX.Element {
  const { t } = useTranslation()
  const people = useAppStore(s => s.people)
  const families = useAppStore(s => s.families)
  const selectPerson = useAppStore(s => s.selectPerson)
  const [direction, setDirection] = useState<'TB' | 'LR' | 'compact'>('TB')
  const [layout, setLayout] = useState<WholeLayout | null>(null)
  const [columns, setColumns] = useState(24)
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [fontId, setFontId] = useState<TemplateFontId>('lora')
  const [font, setFont] = useState<LoadedTemplateFont | null>(null)
  const [dates, setDates] = useState(true)
  const [places, setPlaces] = useState(false)
  const [hideLiving, setHideLiving] = useState(false)
  const [title, setTitle] = useState('')
  const [query, setQuery] = useState('')
  const [focus, setFocus] = useState<{ id: string; nonce: number } | null>(null)
  const [fit, setFit] = useState(0)
  const [format, setFormat] = useState<'pdf' | 'svg'>('pdf')
  const [pageMode, setPageMode] = useState<'single' | 'tiled'>('single')
  const [paper, setPaper] = useState<'A4' | 'A3' | 'A2' | 'A1' | 'A0'>('A3')
  const [widthMm, setWidthMm] = useState(914)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setLayout(null); setError(false)
    const worker = new Worker(new URL('../../lib/wholeTree.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = event => { if (event.data.error) setError(true); else setLayout(event.data.layout) }
    worker.onerror = () => setError(true)
    worker.postMessage({ people: people.map(p => ({ id: p.id })), families, direction, columns })
    return () => worker.terminate()
  }, [people, families, direction, columns, retry])
  useEffect(() => {
    let active = true
    setFont(null)
    loadTemplateFont(fontId).then(value => { if (active) setFont(value) }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [fontId, retry])
  const artwork = useMemo(() => layout && font ? wholeTreeSvg(layout, people, families, {
    compact: direction === 'compact', title: title.trim() || t('whole.name'), dates, places, hideLiving, family: font.family, fontCss: font.css, t, measure: browserTextMeasure(font.family)
  }) : null, [layout, direction, font, people, families, title, dates, places, hideLiving, t])
  const matches = useMemo(() => query.trim() ? people.filter(p => fullName(p).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).slice(0, 30) : [], [people, query])
  const focusNode = layout?.nodes.find(n => n.kind === 'person' && n.refId === focus?.id)
  const pageHeight = layout ? widthMm * layout.height / layout.width : 0
  const namePt = layout && artwork ? artwork.minNameSize * widthMm / layout.width * 72 / 25.4 : 0
  const [tileWidth, tileHeight] = ({ A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] } as const)[paper]
  const tileColumns = layout ? Math.max(1, Math.ceil((layout.width * 25.4 / 96 - tileWidth) / (tileWidth - 8)) + 1) : 1
  const tileRows = layout ? Math.max(1, Math.ceil((layout.height * 25.4 / 96 - tileHeight) / (tileHeight - 8)) + 1) : 1
  // One rule for the dialog and the exporter: SVG has no upper size limit, only PDF pages do.
  const sizeProblem = layout ? plotterSizeProblem(layout.width, layout.height, widthMm, format) : null
  const invalidPage = sizeProblem !== null
  const exportFile = async (): Promise<void> => {
    if (!layout || !artwork || busy) return
    setBusy(true)
    try {
      const result = await window.api.tree.exportImage({
        width: layout.width, height: layout.height, pieces: artwork.pieces, defs: artwork.defs, background: '#ffffff',
        format, pdfLayout: pageMode, pageWidthMm: format === 'svg' || pageMode === 'single' ? widthMm : undefined,
        paper, orientation: 'landscape', overlapMm: 8, cropMarks: true, fileName: 'TreeMonk-complete-family-tree'
      })
      if (result) toast.success(t('export.done', { pages: result.pages, path: result.path }))
    } catch (error) { toast.error(t('export.failed', { error: String(error) })) }
    finally { setBusy(false) }
  }
  const ready = !!artwork && !!layout && !error
  return <section data-testid="whole-tree" data-ready={ready} className="absolute inset-0 flex min-h-0 flex-col pt-28">
    <div className="shrink-0 space-y-2 border-b border-border bg-background/90 px-5 pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">{t('whole.summary', { people: people.length, families: families.length, groups: layout?.groups.length ?? '…' })}</p><Button size="sm" variant="outline" onClick={() => setFit(n => n + 1)}>{t('templates.fit')}</Button></div>
      <p className="text-xs text-muted-foreground">{t('whole.intro')}</p>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        {direction === 'compact' && <label>{t('whole.columns')} <select data-testid="whole-columns" className="rounded border bg-background p-1.5" value={columns} onChange={event => setColumns(Number(event.target.value))}>{[12, 18, 24, 36, 48].map(n => <option key={n}>{n}</option>)}</select></label>}
        <label>{t('whole.layout')} <select data-testid="whole-direction" value={direction} onChange={event => setDirection(event.target.value as 'TB' | 'LR' | 'compact')} className="rounded border bg-background p-1.5"><option value="compact">{t('whole.compact')}</option><option value="TB">{t('whole.vertical')}</option><option value="LR">{t('whole.horizontal')}</option></select></label>
        <select data-testid="whole-font" aria-label={t('templates.font')} value={fontId} onChange={event => setFontId(event.target.value as TemplateFontId)} className="rounded border bg-background p-1.5">{TEMPLATE_FONTS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}</select>
        {([['dates', dates, setDates, 'export.datesLabel'], ['places', places, setPlaces, 'export.places'], ['privacy', hideLiving, setHideLiving, 'export.hideLiving']] as const).map(([id, value, set, label]) => <label key={id} className="flex items-center gap-1.5"><input data-testid={`whole-${id}`} type="checkbox" checked={value} onChange={event => set(event.target.checked)} />{t(label)}</label>)}
        <div className="relative"><Input data-testid="whole-search" className="h-8 w-56" value={query} onChange={event => setQuery(event.target.value)} placeholder={t('whole.search')} aria-label={t('whole.search')} />{query.trim() && <div className="absolute left-0 top-full z-20 max-h-60 w-72 overflow-auto rounded border bg-popover shadow-lg">{matches.map(person => <button key={person.id} className="block w-full px-3 py-2 text-left hover:bg-accent" onClick={() => { setFocus({ id: person.id, nonce: Date.now() }); setQuery('') }}>{fullName(person)}</button>)}{!matches.length && <p className="p-3">{t('board.wizard.v2.ui.noMatches')}</p>}</div>}</div>
      </div>
      {direction === 'compact' && <p className="text-xs text-muted-foreground">{t('whole.columnHint')}</p>}
      {!!layout && (layout.cyclic || layout.missing > 0) && <p role="status" className="text-xs text-amber-700">{t('whole.dataWarning')}</p>}
    </div>
    <div className="relative min-h-0 flex-1 bg-stone-100">
      {error ? <div role="alert" className="p-8">{t('whole.failed')} <Button onClick={() => setRetry(n => n + 1)}>{t('templates.retry')}</Button></div> : !ready ? <p role="status" className="p-8">{t('whole.loading')}</p> : !people.length ? <p className="p-8">{t('export.emptyTree')}</p> : <PanZoom minScale={0.005} focusScale={1} fitKey={`${direction}:${layout!.width}:${layout!.height}:${fit}`} contentWidth={layout!.width} contentHeight={layout!.height} focusKey={focus?.nonce} focusX={focusNode ? focusNode.x + focusNode.width / 2 : undefined} focusY={focusNode ? focusNode.y + focusNode.height / 2 : undefined}>
        <Artwork svg={artwork!.svg} onPerson={selectPerson} />
      </PanZoom>}
    </div>
    <Dialog open={exportOpen} onOpenChange={open => { if (!busy) onExportOpenChange(open) }}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
      <DialogHeader><DialogTitle>{t('whole.print')}</DialogTitle><DialogDescription>{t('whole.printHint')}</DialogDescription></DialogHeader>
      <label className="space-y-1 text-sm">{t('export.titleField')}<Input data-testid="whole-title" value={title} onChange={event => setTitle(event.target.value)} placeholder={t('whole.name')} maxLength={160} /></label>
      <div className="grid grid-cols-2 gap-3 text-sm"><label>{t('export.format')}<select data-testid="whole-format" className="mt-1 w-full rounded border bg-background p-2" value={format} onChange={event => setFormat(event.target.value as 'pdf' | 'svg')}><option>pdf</option><option>svg</option></select></label><label>{t('export.pdfLayout')}<select data-testid="whole-page-mode" className="mt-1 w-full rounded border bg-background p-2" disabled={format === 'svg'} value={pageMode} onChange={event => setPageMode(event.target.value as 'single' | 'tiled')}><option value="single">{t('whole.plotter')}</option><option value="tiled">{t('export.tiled')}</option></select></label></div>
      {format === 'svg' || pageMode === 'single' ? <div className="space-y-3 rounded-xl bg-muted/40 p-4">
        <label className="block text-sm">{t('whole.width')}<Input data-testid="whole-width" type="number" min={MIN_PAGE_WIDTH_MM} max={format === 'pdf' ? MAX_PDF_PAGE_MM : undefined} value={widthMm} onChange={event => setWidthMm(Number(event.target.value))} /></label>
        <div className="flex flex-wrap gap-2">{[594, 841, 914, 1067].map(width => <Button key={width} variant="outline" size="sm" onClick={() => setWidthMm(width)}>{width} mm</Button>)}<Button variant="outline" size="sm" disabled={!layout} onClick={() => setWidthMm(Math.round(layout!.width * 25.4 / 96))}>{t('whole.natural')}</Button></div>
        <p data-testid="whole-dimensions" className="text-sm">{t('export.estSize', { w: Math.round(widthMm), h: Math.round(pageHeight) })}</p>
        <p className="text-sm">{t('whole.textSize', { size: namePt.toFixed(1) })}</p>
        {namePt < 8 && <p className="text-xs text-amber-700">{t('whole.smallText')}</p>}
        {invalidPage && <p role="alert" data-testid="whole-size-problem" className="text-xs text-destructive">{t(sizeProblem === 'pdfTooLarge' ? 'whole.pageLimit' : 'whole.widthMin')}</p>}
      </div> : <label className="text-sm">{t('export.paper')}<select data-testid="whole-paper" value={paper} onChange={event => setPaper(event.target.value as typeof paper)} className="ml-2 rounded border bg-background p-2">{['A4', 'A3', 'A2', 'A1', 'A0'].map(size => <option key={size}>{size}</option>)}</select><p data-testid="whole-tiles" className="mt-2">{t('export.estTiles', { pages: tileColumns * tileRows, cols: tileColumns, rows: tileRows })}</p><p className="mt-2 text-xs text-muted-foreground">{t('whole.tiledHint')}</p></label>}
      <Button data-testid="whole-export" disabled={!ready || !people.length || busy || ((format === 'svg' || pageMode === 'single') && invalidPage)} onClick={() => void exportFile()}>{busy ? t('export.computing') : t('export.action')}</Button>
    </DialogContent></Dialog>
  </section>
}
