import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileDown, ImageDown, Printer, UserRound, Check, Loader2, Frame, Search } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/useAppStore'
import { fullName, cn } from '@/lib/utils'
import { safeFileBase } from '@/lib/fileName'
import { isDesktopApp } from '@/lib/platform'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ExistingPersonPicker } from '@/components/common/ExistingPersonPicker'
import { FamilyTemplatePreview } from './FamilyTemplatePreview'
import {
  TEMPLATE_IDS, templateAncestors, renderTemplateSvg, browserTextMeasure,
  templatePageSvg, templateHtml, paperSize, DEFAULT_GENERATIONS, isLandscapeTemplate, type TemplateId, type TemplatePaper
} from '@/lib/familyTemplates'
import oak from '@/assets/family-templates/oak.png'
import oakDynamic from '@/assets/family-templates/oak-canopy-v2.png'
import botanical from '@/assets/family-templates/botanical-dynamic.png'
import fan from '@/assets/family-templates/fan-dynamic.png'
import archive from '@/assets/family-templates/archive.png'
import deco from '@/assets/family-templates/deco.png'
import atlas from '@/assets/family-templates/atlas.png'
import cyanotype from '@/assets/family-templates/cyanotype.png'
import chronicle from '@/assets/family-templates/chronicle.png'
import { TEMPLATE_FONTS, loadTemplateFont, type TemplateFontId, type LoadedTemplateFont } from '@/lib/templateFonts'

const ART: Record<TemplateId, string> = { oak, botanical, fan, archive, deco, atlas, cyanotype, chronicle }
// Reuse the actual chart geometry, without sample names or language baked into
// the thumbnail. Empty slots create no text paths or duplicate definition ids.
const THUMBNAILS = Object.fromEntries(TEMPLATE_IDS.map(template => [template, renderTemplateSvg({
  template, background: ART[template], slots: [], title: '', subtitle: '',
  showDates: false, showUnknown: false, unknown: '', generations: template === 'oak' ? 4 : 5
}, () => 0).svg])) as Record<TemplateId, string>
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
  const [depth, setDepth] = useState<Record<TemplateId, number>>({ ...DEFAULT_GENERATIONS })
  const [designSearch, setDesignSearch] = useState('')
  const generations = Math.min(depth[template], template === 'oak' ? 5 : 8)
  const [fontId, setFontId] = useState<TemplateFontId>('lora')
  const [font, setFont] = useState<(LoadedTemplateFont & { id: TemplateFontId }) | null>(null)
  const [fontError, setFontError] = useState(false)
  const [fontScale, setFontScale] = useState(1)
  const [dpi, setDpi] = useState(150)
  const [customTitle, setCustomTitle] = useState('')
  const [showTitle, setShowTitle] = useState(true)
  const [showTemplateName, setShowTemplateName] = useState(true)
  const [showGenerationCount, setShowGenerationCount] = useState(true)
  const [showDates, setShowDates] = useState(true)
  const [showUnknown, setShowUnknown] = useState(false)
  const [picker, setPicker] = useState(false)
  const [background, setBackground] = useState<{ source: string; data: string } | null>(null)
  const [imageError, setImageError] = useState(false)
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState<'pdf' | 'png' | 'print' | null>(null)
  const artwork = template === 'oak' && generations > 4 ? oakDynamic : ART[template]
  const [paperWidth, paperHeight] = paperSize(template, paper)
  const pngWidth = Math.round(paperWidth * dpi / 25.4)
  const pngHeight = Math.round(paperHeight * dpi / 25.4)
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
    void embeddedImage(artwork).then(data => {
      if (active) setBackground({ source: artwork, data })
    }).catch(() => { if (active) setImageError(true) })
    return () => { active = false }
  }, [artwork, retry])
  const ready = background?.source === artwork && font?.id === fontId && !imageError && !fontError
  const rendered = useMemo(() => renderTemplateSvg({
    template,
    background: ready ? background!.data : artwork,
    slots: ancestors.slots,
    title,
    subtitle: t('templates.generations', { count: generations }),
    footerTitle: t(`templates.${template}`),
    showTitle, showTemplateName, showGenerationCount,
    showDates, showUnknown,
    unknown: t('common.unknown'),
    generations, fontFamily: font?.family, fontCss: font?.css, fontScale
  }, measure), [template, ready, background, artwork, ancestors.slots, title, showTitle, showTemplateName, showGenerationCount, showDates, showUnknown, measure, t, i18n.language, generations, font, fontScale])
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
        await window.api.templates.print(html, paper, isLandscapeTemplate(template))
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
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('templates.design')}</h2>
              <span className="text-xs text-muted-foreground">{t('templates.designCount', { count: TEMPLATE_IDS.length })}</span>
            </div>
            <div className="relative">
              <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input data-testid="template-search" className="pl-9" value={designSearch} onChange={e => setDesignSearch(e.target.value)} placeholder={t('templates.searchDesigns')} aria-label={t('templates.searchDesigns')} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {TEMPLATE_IDS.filter(id => t(`templates.${id}`).toLocaleLowerCase(i18n.language).includes(designSearch.trim().toLocaleLowerCase(i18n.language))).map(id => (
                <button key={id} data-testid={`template-${id}`} aria-pressed={template === id} onClick={() => { setTemplate(id); setPaper(recommendedPaper(depth[id])) }} className={cn('relative flex min-w-0 flex-col gap-2 rounded-lg border p-2 text-left transition-colors', template === id ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border bg-card hover:bg-accent')}>
                  <div aria-hidden="true" className="h-16 w-full overflow-hidden rounded-sm bg-white [&>svg]:object-contain" dangerouslySetInnerHTML={{ __html: THUMBNAILS[id] }} />
                  <span className="w-full break-words pr-3 text-xs font-medium leading-snug">{t(`templates.${id}`)}</span>
                  {template === id && <Check className="absolute bottom-2 right-1 h-3.5 w-3.5 text-primary" />}
                </button>
              ))}
            </div>
            {!TEMPLATE_IDS.some(id => t(`templates.${id}`).toLocaleLowerCase(i18n.language).includes(designSearch.trim().toLocaleLowerCase(i18n.language))) && <p className="py-3 text-xs text-muted-foreground">{t('templates.noDesigns')}</p>}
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
              <select data-testid="template-generations" value={generations} onChange={e => {
                const count = Number(e.target.value)
                setDepth(v => ({ ...v, [template]: count }))
                setPaper(recommendedPaper(count))
              }} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm disabled:opacity-60">
                {(template === 'oak' ? [4, 5] : [4, 5, 6, 7, 8]).map(count => <option key={count} value={count}>{t('templates.generations', { count })} · {2 ** count - 1} {t('templates.places', { count: 2 ** count - 1 })}</option>)}
              </select>
            </label>
            {template === 'oak' && <p className="text-xs leading-relaxed text-muted-foreground">{t('templates.oakDepth')}</p>}
            {(template === 'archive' || template === 'chronicle') && generations >= 6 && <p className="text-xs leading-relaxed text-muted-foreground">{t('templates.denseLayout')}</p>}
            <fieldset className="space-y-2 rounded-lg border border-border p-3">
              <legend className="px-1 text-xs font-semibold">{t('templates.annotations')}</legend>
              <label className="flex cursor-pointer items-center gap-2 text-xs"><input data-testid="template-show-title" className="accent-primary" type="checkbox" checked={showTitle} onChange={e => setShowTitle(e.target.checked)} />{t('templates.showTitle')}</label>
              <label className={cn('flex items-center gap-2 text-xs', template === 'oak' ? 'opacity-50' : 'cursor-pointer')}><input data-testid="template-show-name" className="accent-primary" type="checkbox" checked={showTemplateName} disabled={template === 'oak'} onChange={e => setShowTemplateName(e.target.checked)} />{t('templates.showTemplateName')}</label>
              <label className={cn('flex items-center gap-2 text-xs', template === 'oak' ? 'opacity-50' : 'cursor-pointer')}><input data-testid="template-show-generation-count" className="accent-primary" type="checkbox" checked={showGenerationCount} disabled={template === 'oak'} onChange={e => setShowGenerationCount(e.target.checked)} />{t('templates.showGenerationCount')}</label>
              <label className="block space-y-1.5 pt-1 text-xs font-medium">
                <span>{t('templates.title')}</span>
                <Input data-testid="template-title" value={customTitle} placeholder={title} disabled={!showTitle} maxLength={100} onChange={e => setCustomTitle(e.target.value)} />
              </label>
            </fieldset>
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
            <label className="flex cursor-pointer items-center gap-2 text-xs"><input data-testid="template-show-dates" type="checkbox" checked={showDates} onChange={e => setShowDates(e.target.checked)} />{t('templates.showDates')}</label>
            <label className="flex cursor-pointer items-center gap-2 text-xs"><input data-testid="template-show-unknown" type="checkbox" checked={showUnknown} onChange={e => setShowUnknown(e.target.checked)} />{t('templates.showUnknown')}</label>
            <p className="text-xs leading-relaxed text-muted-foreground">{t('templates.scope', { count: generations, total: ancestors.slots.length })}</p>
            {generations >= 7 && <p className="text-xs leading-relaxed text-muted-foreground">{t('templates.largePaper')}</p>}
          </section>
          {(ancestors.ambiguous || ancestors.cycle || rendered.smallText) && <div role="status" className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed">
            {ancestors.ambiguous && <p>{t('templates.ambiguous')}</p>}
            {ancestors.cycle && <p>{t('templates.cycle')}</p>}
            {rendered.smallText && <p>{t('templates.smallText')}</p>}
          </div>}
        </aside>
        <FamilyTemplatePreview svg={page} paper={paper} generations={generations}
          pageWidth={paperWidth} pageHeight={paperHeight} resetKey={`${template}:${paper}:${generations}:${rootId}`}
          ready={ready} error={imageError || fontError} onRetry={() => setRetry(v => v + 1)} />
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
