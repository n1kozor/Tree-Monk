import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileDown, ImageDown, Printer } from 'lucide-react'
import { toast } from 'sonner'
import archive from '@/assets/family-templates/archive.png'
import atlas from '@/assets/family-templates/atlas.png'
import botanical from '@/assets/family-templates/botanical-dynamic.png'
import chronicle from '@/assets/family-templates/chronicle.png'
import cyanotype from '@/assets/family-templates/cyanotype.png'
import deco from '@/assets/family-templates/deco.png'
import fan from '@/assets/family-templates/fan-dynamic.png'
import oakDynamic from '@/assets/family-templates/oak-canopy-v2.png'
import oak from '@/assets/family-templates/oak.png'
import { PersonField } from '@/components/common/PersonField'
import { PanelGroup } from '@/components/layout/Canvas'
import { Page, PageFill, PageHeader, SearchField } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Check } from '@/components/ui/check'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { percent, SliderRow } from '@/components/ui/slider'
import {
  browserTextMeasure,
  DEFAULT_GENERATIONS,
  isLandscapeTemplate,
  paperSize,
  renderTemplateSvg,
  TEMPLATE_IDS,
  templateAncestors,
  templateHtml,
  templatePageSvg,
  type TemplateId,
  type TemplatePaper
} from '@/lib/familyTemplates'
import { safeFileBase } from '@/lib/fileName'
import { norm } from '@/lib/nameMatch'
import { isDesktopApp } from '@/lib/platform'
import { loadTemplateFont, TEMPLATE_FONTS, type TemplateFontId } from '@/lib/templateFonts'
import { cn, formatNumber, fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { FamilyTemplatePreview } from './FamilyTemplatePreview'

const ART: Record<TemplateId, string> = { oak, botanical, fan, archive, deco, atlas, cyanotype, chronicle }

/** The real drawing of every design, without anybody in it: no names, no language. */
const THUMBNAILS = Object.fromEntries(
  TEMPLATE_IDS.map((template) => [
    template,
    renderTemplateSvg(
      {
        template,
        background: ART[template],
        slots: [],
        title: '',
        subtitle: '',
        showDates: false,
        showUnknown: false,
        unknown: '',
        generations: template === 'oak' ? 4 : 5
      },
      () => 0
    ).svg
  ])
) as Record<TemplateId, string>

const PAPERS: readonly TemplatePaper[] = ['A4', 'A3', 'A2', 'A1']
const paperFor = (generations: number): TemplatePaper =>
  generations >= 7 ? 'A1' : generations === 6 ? 'A2' : 'A3'
const depthsOf = (template: TemplateId): readonly number[] => (template === 'oak' ? [4, 5] : [4, 5, 6, 7, 8])

const embedded = new Map<string, Promise<string>>()
/** The picture as a data URL, so that what is saved or printed needs no file beside it. */
function embeddedImage(url: string): Promise<string> {
  let picture = embedded.get(url)
  if (!picture) {
    picture = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error('Template image unavailable')
        return response.blob()
      })
      .then(
        (blob) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result))
            reader.onerror = () => reject(new Error('Template image unavailable'))
            reader.readAsDataURL(blob)
          })
      )
      .catch((error) => {
        embedded.delete(url)
        throw error
      })
    embedded.set(url, picture)
  }
  return picture
}

/** What `load` gives for `key`; until it is there, what it gave for the one before. */
function useLoaded<K extends string, T>(
  key: K,
  load: (key: K) => Promise<T>,
  attempt: number
): { value: T | undefined; ready: boolean; failed: boolean } {
  const [last, setLast] = useState<{ key: K; value?: T; failed: boolean } | null>(null)
  useEffect(() => {
    let current = true
    load(key).then(
      (value) => current && setLast({ key, value, failed: false }),
      () => current && setLast((before) => ({ key, value: before?.value, failed: true }))
    )
    return () => {
      current = false
    }
  }, [key, load, attempt])
  const settled = last?.key === key
  return { value: last?.value, ready: settled && !last.failed, failed: settled && last.failed }
}

/** A person's ancestors on a drawing made to be framed, ready for the printer. */
export function FamilyTemplatesView(): JSX.Element {
  const { t } = useTranslation()
  const desktop = isDesktopApp()
  const people = useAppStore((s) => s.people)
  const families = useAppStore((s) => s.families)
  const [chosenId, setChosenId] = useState('')
  const person = useAppStore(
    (s) => s.peopleById.get(chosenId) ?? s.peopleById.get(s.defaultRootId ?? '') ?? s.peopleById.get(s.treeRootId ?? '')
  )

  const [template, setTemplate] = useState<TemplateId>('oak')
  const [depth, setDepth] = useState<Record<TemplateId, number>>(DEFAULT_GENERATIONS)
  const [paper, setPaper] = useState<TemplatePaper>('A3')
  const [dpi, setDpi] = useState<'150' | '300'>('150')
  const [fontId, setFontId] = useState<TemplateFontId>('lora')
  const [fontScale, setFontScale] = useState(1)
  const [ownTitle, setOwnTitle] = useState('')
  const [shown, setShown] = useState({
    title: true,
    templateName: true,
    generationCount: true,
    dates: true,
    unknown: false
  })
  const [search, setSearch] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState<'pdf' | 'png' | 'print' | null>(null)

  const depths = depthsOf(template)
  const generations = Math.min(depth[template], depths[depths.length - 1])
  const artwork = template === 'oak' && generations > 4 ? oakDynamic : ART[template]
  const picture = useLoaded(artwork, embeddedImage, attempt)
  const font = useLoaded(fontId, loadTemplateFont, attempt)
  const ready = picture.ready && font.ready

  const title = ownTitle.trim() || (person ? t('templates.defaultTitle', { name: fullName(person) }) : t('nav.templates'))
  const ancestors = useMemo(
    () => templateAncestors(person?.id ?? '', people, families, generations),
    [person?.id, people, families, generations]
  )
  const measure = useMemo(() => browserTextMeasure(font.value?.family), [font.value])
  const drawing = useMemo(
    () =>
      renderTemplateSvg(
        {
          template,
          background: ready ? picture.value! : artwork,
          slots: ancestors.slots,
          title,
          subtitle: t('templates.generations', { count: generations }),
          footerTitle: t(`templates.${template}`),
          showTitle: shown.title,
          showTemplateName: shown.templateName,
          showGenerationCount: shown.generationCount,
          showDates: shown.dates,
          showUnknown: shown.unknown,
          unknown: t('common.unknown'),
          generations,
          fontFamily: font.value?.family,
          fontCss: font.value?.css,
          fontScale
        },
        measure
      ),
    [template, ready, picture.value, artwork, ancestors.slots, title, t, generations, shown, font.value, fontScale, measure]
  )
  const page = useMemo(() => templatePageSvg(drawing.svg, template, paper), [drawing.svg, template, paper])
  const [paperWidth, paperHeight] = paperSize(template, paper)
  const pixels = (mm: number): number => Math.round((mm * Number(dpi)) / 25.4)

  const save = async (as: 'pdf' | 'png' | 'print'): Promise<void> => {
    if (!person) return
    setBusy(as)
    try {
      const { exportPdf, exportPng, print } = window.api.templates
      const html = templateHtml(page, template, paper, title)
      const name = safeFileBase(`TreeMonk-${fullName(person)}-${template}`)
      if (as === 'print') await print(html, paper, isLandscapeTemplate(template))
      else {
        const saved =
          as === 'pdf'
            ? await exportPdf(html, name)
            : await exportPng(html, name, pixels(paperWidth), pixels(paperHeight), Number(dpi))
        if (saved) toast.success(t('templates.saved'))
      }
    } catch (error) {
      toast.error(t('templates.outputError'), { description: String((error as Error).message ?? error) })
    } finally {
      setBusy(null)
    }
  }
  const output = (as: 'pdf' | 'png' | 'print'): { disabled: boolean; busy: boolean; onClick: () => void } => ({
    disabled: !desktop || !person || !ready || !!busy,
    busy: busy === as,
    onClick: () => void save(as)
  })

  const designs = TEMPLATE_IDS.filter((id) => norm(t(`templates.${id}`)).includes(norm(search)))
  const tick = (key: keyof typeof shown, label: string, testId: string, disabled = false): JSX.Element => (
    <Check
      label={t(label)}
      checked={shown[key]}
      disabled={disabled}
      onChange={(on) => setShown((now) => ({ ...now, [key]: on }))}
      data-testid={testId}
    />
  )
  const warnings = [
    ancestors.ambiguous && 'templates.ambiguous',
    ancestors.cycle && 'templates.cycle',
    drawing.smallText && 'templates.smallText'
  ].filter((key) => key !== false)

  return (
    <Page data-testid="family-templates">
      <PageHeader
        view="templates"
        subtitle={desktop ? t('templates.intro') : t('webLocal.desktopOnlyToast')}
        actions={
          <>
            <Button variant="outline" data-testid="template-print" {...output('print')}>
              <Printer />
              {t('print.print')}
            </Button>
            <Button variant="outline" data-testid="template-save-png" {...output('png')}>
              <ImageDown />
              {t('templates.savePng')}
            </Button>
            <Button data-testid="template-save" {...output('pdf')}>
              <FileDown />
              {t('templates.savePdf')}
            </Button>
          </>
        }
      />
      <PageFill className="flex-row gap-5">
        <Card className="flex w-80 shrink-0 flex-col overflow-hidden">
          <div data-testid="template-settings" className="min-h-0 divide-y divide-border/60 overflow-y-auto">
            <PanelGroup title={t('templates.design')}>
              <SearchField
                value={search}
                onChange={setSearch}
                placeholder={t('templates.searchDesigns')}
                className="max-w-none"
                data-testid="template-search"
              />
              <div className="grid grid-cols-2 gap-2">
                {designs.map((id) => (
                  <button
                    key={id}
                    type="button"
                    data-testid={`template-${id}`}
                    aria-pressed={template === id}
                    onClick={() => {
                      setTemplate(id)
                      setPaper(paperFor(depth[id]))
                    }}
                    className={cn(
                      'min-w-0 space-y-2 rounded-xl border p-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      template === id ? 'tm-chosen border-primary/50' : 'border-border hover:border-foreground/25'
                    )}
                  >
                    <div
                      aria-hidden
                      className="h-16 overflow-hidden rounded-md bg-white [&>svg]:object-contain"
                      dangerouslySetInnerHTML={{ __html: THUMBNAILS[id] }}
                    />
                    <span className="block break-words px-0.5 text-xs font-medium leading-4">{t(`templates.${id}`)}</span>
                  </button>
                ))}
              </div>
              {!designs.length && <p className="text-xs text-muted-foreground">{t('templates.noDesigns')}</p>}
            </PanelGroup>

            <PanelGroup className="space-y-4">
              <Field
                label={t('templates.root')}
                note={
                  person
                    ? t('templates.filled', {
                        count: ancestors.slots.filter((slot) => slot.person).length,
                        total: ancestors.slots.length
                      })
                    : !people.length && t('templates.empty')
                }
              >
                <PersonField
                  className="w-full max-w-none"
                  label={t('templates.choosePerson')}
                  value={person?.id}
                  onChange={(id) => {
                    setChosenId(id)
                    setOwnTitle('')
                  }}
                  data-testid="template-person"
                />
              </Field>
              <Field
                label={t('templates.depth')}
                note={
                  template === 'oak'
                    ? t('templates.oakDepth')
                    : (template === 'archive' || template === 'chronicle') && generations >= 6 && t('templates.denseLayout')
                }
              >
                <Select
                  className="w-full"
                  label={t('templates.depth')}
                  value={String(generations)}
                  onChange={(value) => {
                    setDepth((now) => ({ ...now, [template]: Number(value) }))
                    setPaper(paperFor(Number(value)))
                  }}
                  options={depths.map((count) => {
                    const places = 2 ** count - 1
                    return {
                      value: String(count),
                      label: `${t('templates.generations', { count })} · ${places} ${t('templates.places', { count: places })}`
                    }
                  })}
                  data-testid="template-generations"
                />
              </Field>
            </PanelGroup>

            <PanelGroup title={t('templates.annotations')}>
              <Input
                aria-label={t('templates.title')}
                data-testid="template-title"
                value={ownTitle}
                placeholder={title}
                disabled={!shown.title}
                maxLength={100}
                onChange={(e) => setOwnTitle(e.target.value)}
              />
              <div>
                {tick('title', 'templates.showTitle', 'template-show-title')}
                {/* The oak has no foot to write them on. */}
                {tick('templateName', 'templates.showTemplateName', 'template-show-name', template === 'oak')}
                {tick('generationCount', 'templates.showGenerationCount', 'template-show-generation-count', template === 'oak')}
                {tick('dates', 'templates.showDates', 'template-show-dates')}
                {tick('unknown', 'templates.showUnknown', 'template-show-unknown')}
              </div>
              <Field label={t('templates.font')}>
                <Select
                  className="w-full"
                  label={t('templates.font')}
                  value={fontId}
                  onChange={setFontId}
                  options={TEMPLATE_FONTS.map(({ id, label }) => ({ value: id, label }))}
                  data-testid="template-font"
                />
              </Field>
              <SliderRow
                label={t('templates.fontSize')}
                value={fontScale}
                min={0.8}
                max={1.2}
                step={0.05}
                format={percent}
                onChange={setFontScale}
                data-testid="template-font-size"
              />
            </PanelGroup>

            <PanelGroup>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('templates.paper')}>
                  <Select
                    className="w-full"
                    label={t('templates.paper')}
                    value={paper}
                    onChange={setPaper}
                    options={PAPERS.map((value) => ({ value, label: value }))}
                    data-testid="template-paper"
                  />
                </Field>
                <Field label={t('templates.resolution')}>
                  <Select
                    className="w-full"
                    label={t('templates.resolution')}
                    value={dpi}
                    onChange={setDpi}
                    options={(['150', '300'] as const).map((value) => ({ value, label: `${value} DPI` }))}
                    data-testid="template-dpi"
                  />
                </Field>
              </div>
              <p className="text-xs leading-4 text-muted-foreground">
                PNG: {formatNumber(pixels(paperWidth))} × {formatNumber(pixels(paperHeight))} px
              </p>
              {generations >= 7 && (
                <p className="text-xs leading-4 text-muted-foreground">{t('templates.largePaper')}</p>
              )}
            </PanelGroup>

            {warnings.length > 0 && (
              <div role="status" className="space-y-2 bg-amber-500/10 p-4 text-xs leading-4 text-amber-800 dark:text-amber-300">
                {warnings.map((key) => (
                  <p key={key}>{t(key)}</p>
                ))}
              </div>
            )}
          </div>
        </Card>

        <FamilyTemplatePreview
          svg={page}
          pageWidth={paperWidth}
          pageHeight={paperHeight}
          resetKey={`${template}:${paper}:${generations}:${person?.id}`}
          ready={ready}
          error={picture.failed || font.failed}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      </PageFill>
    </Page>
  )
}
