import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileDown, ImageDown, Printer, UserRound, Check, Loader2, Frame, ZoomIn, ZoomOut } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/useAppStore'
import { fullName, cn } from '@/lib/utils'
import { safeFileBase } from '@/lib/fileName'
import { isDesktopApp } from '@/lib/platform'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ExistingPersonPicker } from '@/components/common/ExistingPersonPicker'
import {
  TEMPLATE_IDS, templateAncestors, renderTemplateSvg, browserTextMeasure,
  templatePageSvg, templateHtml, paperSize, type TemplateId, type TemplatePaper
} from '@/lib/familyTemplates'
import oak from '@/assets/family-templates/oak.png'
import botanical from '@/assets/family-templates/botanical-dynamic.png'
import fan from '@/assets/family-templates/fan-dynamic.png'
import botanicalThumb from '@/assets/family-templates/botanical.png'
import fanThumb from '@/assets/family-templates/fan.png'
import { TEMPLATE_FONTS, loadTemplateFont, type TemplateFontId, type LoadedTemplateFont } from '@/lib/templateFonts'

const ART = { oak, botanical, fan }
const THUMBNAILS = { oak, botanical: botanicalThumb, fan: fanThumb }
const recommendedPaper = (generations: number): TemplatePaper => generations >= 7 ? 'A1' : generations === 6 ? 'A2' : 'A3'
const images = new Map<string, Promise<string>>()
/** Embed the bundled artwork so print/export never relies on a file:// URL. */
function embeddedImage(url: string): Promise<string> {
  if (!images.has(url)) {
    const pending = fetch(url).then(response => {
      if (!response.ok) throw new Error('Template image unavailable')
      return response.blob()
    }).then(blob => new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(new Error('Template image unavailable'))
      reader.readAsDataURL(blob)
    })).catch(error => { images.delete(url); throw error })
    images.set(url, pending)
  }
  return images.get(url)!
}

export function FamilyTemplatesView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const desktop = isDesktopApp()
  const people = useAppStore(s => s.people)
  const families = useAppStore(s => s.families)
  const defaultRoot = useAppStore(s => s.defaultRootId)
  const treeRoot = useAppStore(s => s.treeRootId)
  const [rootId, setRootId] = useState(defaultRoot || treeRoot || '')
  useEffect(() => {
    // The database/settings may finish loading after the retained menu mounts.
    if (!rootId && (defaultRoot || treeRoot)) setRootId(defaultRoot || treeRoot || '')
  }, [rootId, defaultRoot, treeRoot])
  const [template, setTemplate] = useState<TemplateId>('oak')
  const [paper, setPaper] = useState<TemplatePaper>('A3')
  const [depth, setDepth] = useState({ oak: 4, botanical: 7, fan: 5 })
  const generations = depth[template]
  const [fontId, setFontId] = useState<TemplateFontId>('lora')
  const [font, setFont] = useState<(LoadedTemplateFont & { id: TemplateFontId }) | null>(null)
  const [fontError, setFontError] = useState(false)
  const [fontScale, setFontScale] = useState(1)
  const [dpi, setDpi] = useState(150)
  const [customTitle, setCustomTitle] = useState('')
  const [showDates, setShowDates] = useState(true)
  const [showUnknown, setShowUnknown] = useState(false)
  const [picker, setPicker] = useState(false)
  const [zoom, setZoom] = useState(100)
  const [background, setBackground] = useState<{ template: TemplateId; data: string } | null>(null)
  const [imageError, setImageError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState<'pdf' | 'png' | 'print' | null>(null)
  const previewContainer = useRef<HTMLDivElement>(null)
  const [previewSize, setPreviewSize] = useState({ width: 800, height: 600 })
  useEffect(() => {
    const element = previewContainer.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0 && entry.contentRect.height > 0) {
        setPreviewSize({ width: entry.contentRect.width, height: entry.contentRect.height })
      }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const [paperWidth, paperHeight] = paperSize(template, paper)
  const pngWidth = Math.round(paperWidth * dpi / 25.4)
  const pngHeight = Math.round(paperHeight * dpi / 25.4)
  const previewWidth = Math.max(100, Math.min(previewSize.width, previewSize.height * paperWidth / paperHeight)) * zoom / 100
  const person = people.find(p => p.id === rootId)
  const title = customTitle.trim() || (person ? t('templates.defaultTitle', { name: fullName(person) }) : t('nav.templates'))
  const ancestors = useMemo(() => templateAncestors(person?.id ?? '', people, families, generations), [person?.id, people, families, generations])
  const measure = useMemo(() => browserTextMeasure(font?.family), [font])
  useEffect(() => {
    let active = true
    setFontError(false)
    void loadTemplateFont(fontId).then(loaded => {
      if (active) setFont({ ...loaded, id: fontId })
    }).catch(() => { if (active) setFontError(true) })
    return () => { active = false }
  }, [fontId, retry])
  useEffect(() => {
    let active = true
    setImageError(false)
    void embeddedImage(ART[template]).then(data => {
      if (active) setBackground({ template, data })
    }).catch(() => { if (active) setImageError(true) })
    return () => { active = false }
  }, [template, retry])
  const ready = background?.template === template && font?.id === fontId && !imageError && !fontError
  const rendered = useMemo(() => renderTemplateSvg({
    template,
    background: ready ? background!.data : ART[template],
    slots: ancestors.slots,
    title,
    subtitle: t('templates.generations', { count: generations }),
    showDates, showUnknown,
    unknown: t('common.unknown'),
    generations, fontFamily: font?.family, fontCss: font?.css, fontScale
  }, measure), [template, ready, background, ancestors.slots, title, showDates, showUnknown, measure, t, i18n.language, generations, font, fontScale])
  const page = useMemo(() => templatePageSvg(rendered.svg, template, paper), [rendered.svg, template, paper])
  const run = async (action: 'pdf' | 'png' | 'print'): Promise<void> => {
    if (!desktop || !person || !ready || busy) return
    setBusy(action)
    try {
      const html = templateHtml(page, template, paper, title)
      if (action === 'pdf' || action === 'png') {
        const name = safeFileBase(`TreeMonk-${fullName(person)}-${template}`)
        const result = action === 'pdf'
          ? await window.api.templates.exportPdf(html, name)
          : await window.api.templates.exportPng(html, name, pngWidth, pngHeight, dpi)
        if (result) toast.success(t('templates.saved'))
      } else {
        await window.api.templates.print(html, paper, template !== 'botanical')
      }
    } catch (error) {
      toast.error(t('templates.outputError'), { description: String((error as Error).message ?? error) })
    } finally { setBusy(null) }
  }

  return (
    <div data-testid="family-templates" className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold"><Frame className="h-5 w-5 text-primary" />{t('nav.templates')}</h1>
          <p className="mt-1 text-xs text-muted-foreground">{t('templates.intro')}</p>
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Button data-testid="template-save" disabled={!desktop || !person || !ready || !!busy} onClick={() => void run('pdf')} className="gap-2">
              {busy === 'pdf' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}{t('templates.savePdf')}
            </Button>
            <Button data-testid="template-save-png" variant="outline" disabled={!desktop || !person || !ready || !!busy} onClick={() => void run('png')} className="gap-2">
              {busy === 'png' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageDown className="h-4 w-4" />}{t('templates.savePng')}
            </Button>
            <Button data-testid="template-print" variant="outline" disabled={!desktop || !person || !ready || !!busy} onClick={() => void run('print')} className="gap-2">
              {busy === 'print' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}{t('print.print')}
            </Button>
          </div>
          {!desktop && <p className="text-xs text-muted-foreground">{t('webLocal.desktopOnlyToast')}</p>}
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="w-72 shrink-0 space-y-5 overflow-y-auto border-r border-border p-4 xl:w-80">
          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('templates.design')}</h2>
            {TEMPLATE_IDS.map(id => (
              <button key={id} data-testid={`template-${id}`} aria-pressed={template === id} onClick={() => { setTemplate(id); setPaper(recommendedPaper(depth[id])); setZoom(100) }} className={cn('flex w-full items-center gap-3 rounded-xl border p-2 text-left transition-colors', template === id ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border bg-card hover:bg-accent')}>
                <img src={THUMBNAILS[id]} alt="" className="h-16 w-24 rounded-md bg-white object-contain" />
                <span className="min-w-0 flex-1 text-sm font-medium">{t(`templates.${id}`)}</span>
                {template === id && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </button>
            ))}
          </section>
          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('templates.root')}</h2>
            <Button data-testid="template-person" variant="outline" disabled={!people.length || !!busy} className="h-auto w-full justify-start gap-2 whitespace-normal py-3 text-left" onClick={() => setPicker(true)}>
              <UserRound className="h-4 w-4 shrink-0" /><span className="break-words">{person ? fullName(person) : t('templates.choosePerson')}</span>
            </Button>
            {!people.length && <p className="text-xs text-muted-foreground">{t('templates.empty')}</p>}
            {person && <p className="text-xs text-muted-foreground">{t('templates.filled', { count: ancestors.slots.filter(s => s.person).length, total: ancestors.slots.length })}</p>}
          </section>
          <section className="space-y-3">
            <label className="block space-y-1.5 text-xs font-medium">
              <span>{t('templates.depth')}</span>
              <select data-testid="template-generations" value={generations} disabled={template === 'oak'} onChange={e => {
                const count = Number(e.target.value)
                setDepth(v => ({ ...v, [template]: count }))
                setPaper(recommendedPaper(count))
                setZoom(100)
              }} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm disabled:opacity-60">
                {[4, 5, 6, 7, 8].map(count => <option key={count} value={count}>{t('templates.generations', { count })} · {2 ** count - 1} {t('templates.places')}</option>)}
              </select>
            </label>
            {template === 'oak' && <p className="text-xs leading-relaxed text-muted-foreground">{t('templates.oakDepth')}</p>}
            <label className="block space-y-1.5 text-xs font-medium">
              <span>{t('templates.title')}</span>
              <Input data-testid="template-title" value={customTitle} placeholder={title} maxLength={100} onChange={e => setCustomTitle(e.target.value)} />
            </label>
            <label className="block space-y-1.5 text-xs font-medium">
              <span>{t('templates.font')}</span>
              <select data-testid="template-font" value={fontId} onChange={e => setFontId(e.target.value as TemplateFontId)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                {TEMPLATE_FONTS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <label className="block space-y-1.5 text-xs font-medium">
              <span className="flex justify-between"><span>{t('templates.fontSize')}</span><span>{Math.round(fontScale * 100)}%</span></span>
              <input data-testid="template-font-size" className="w-full accent-primary" type="range" min="0.8" max="1.2" step="0.05" value={fontScale} onChange={e => setFontScale(Number(e.target.value))} />
            </label>
            <label className="block space-y-1.5 text-xs font-medium">
              <span>{t('templates.paper')}</span>
              <select data-testid="template-paper" value={paper} onChange={e => setPaper(e.target.value as TemplatePaper)} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                <option value="A4">A4</option><option value="A3">A3</option><option value="A2">A2</option><option value="A1">A1</option>
              </select>
            </label>
            <label className="block space-y-1.5 text-xs font-medium">
              <span>{t('templates.resolution')}</span>
              <select data-testid="template-dpi" value={dpi} onChange={e => setDpi(Number(e.target.value))} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                <option value="150">150 DPI</option><option value="300">300 DPI</option>
              </select>
              <span className="block font-normal text-muted-foreground">{pngWidth.toLocaleString(i18n.language)} × {pngHeight.toLocaleString(i18n.language)} px</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-xs"><input type="checkbox" checked={showDates} onChange={e => setShowDates(e.target.checked)} />{t('templates.showDates')}</label>
            <label className="flex cursor-pointer items-center gap-2 text-xs"><input type="checkbox" checked={showUnknown} onChange={e => setShowUnknown(e.target.checked)} />{t('templates.showUnknown')}</label>
            <p className="text-xs leading-relaxed text-muted-foreground">{t('templates.scope', { count: generations, total: ancestors.slots.length })}</p>
            {generations >= 7 && <p className="text-xs leading-relaxed text-muted-foreground">{t('templates.largePaper')}</p>}
          </section>
          {(ancestors.ambiguous || ancestors.cycle || rendered.smallText) && <div role="status" className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed">
            {ancestors.ambiguous && <p>{t('templates.ambiguous')}</p>}
            {ancestors.cycle && <p>{t('templates.cycle')}</p>}
            {rendered.smallText && <p>{t('templates.smallText')}</p>}
          </div>}
        </aside>
        <main className="flex min-w-0 flex-1 flex-col bg-muted/30">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground">
            <span>{t('templates.preview')} · {paper} · {t('templates.generations', { count: generations })}</span>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={t('templates.zoomOut')} disabled={zoom === 100} onClick={() => setZoom(v => Math.max(100, v - 25))}><ZoomOut className="h-4 w-4" /></Button>
              <button className="min-w-12 text-center tabular-nums" title={t('templates.fit')} onClick={() => setZoom(100)}>{zoom}%</button>
              <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={t('templates.zoomIn')} disabled={zoom === 400} onClick={() => setZoom(v => Math.min(400, v + 25))}><ZoomIn className="h-4 w-4" /></Button>
            </div>
          </div>
          <div ref={previewContainer} className="min-h-0 flex-1 overflow-auto p-5">
            {imageError || fontError ? <div role="alert" className="space-y-3 p-6 text-center"><p>{t('templates.imageError')}</p><Button variant="outline" onClick={() => setRetry(v => v + 1)}>{t('templates.retry')}</Button></div> : (
              <div data-testid="template-preview" data-ready={ready} className="mx-auto bg-white shadow-lg" style={{ width: previewWidth }} dangerouslySetInnerHTML={{ __html: page }} />
            )}
          </div>
        </main>
      </div>
      <Dialog open={picker} onOpenChange={setPicker}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>{t('templates.choosePerson')}</DialogTitle></DialogHeader>
          <ExistingPersonPicker onPick={p => { setRootId(p.id); setCustomTitle(''); setPicker(false) }} />
        </DialogContent>
      </Dialog>
    </div>
  )
}
