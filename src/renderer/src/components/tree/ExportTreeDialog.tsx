import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Printer } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Check } from '@/components/ui/check'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { SliderRow } from '@/components/ui/slider'
import { Swatches } from '@/components/ui/swatches'
import { chartFontFaceCss, chartFontFamily } from '@/lib/chartFonts'
import { formatNumber, sentenceCase } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { usePedigreeSettings } from '@/store/usePedigreeSettings'
import type { ExportPaper, PedigreeCouple, TreeNodeDatum } from '@shared/types'
import { buildFanTreeSvg } from './export/fan'
import { buildPedigreeTreeSvg } from './export/pedigree'
import { PRINT, wrapPoster, type ExportContent } from './export/svgKit'

/** Standing sheets, in mm. */
const PAPERS: Record<ExportPaper, readonly [number, number]> = {
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  A1: [594, 841],
  A0: [841, 1189]
}
const PX_PER_MM = 96 / 25.4
const toMm = (px: number): number => Math.round(px / PX_PER_MM)

const BACKGROUNDS = ['#ffffff', '#faf7ef', '#f3efe4', '#eef2f6', '#efe7d6', '#1f2430', '#0f1118'].map((color) => ({
  key: color,
  color
}))

const DEFAULTS = {
  ancestors: 6,
  descendants: 2,
  photos: true,
  dates: true,
  places: true,
  docs: true,
  hideLiving: false,
  background: PRINT.bg as string,
  format: 'pdf' as 'pdf' | 'svg',
  pdfLayout: 'tiled' as 'tiled' | 'single',
  paper: 'A3' as ExportPaper,
  orientation: 'landscape' as 'landscape' | 'portrait',
  overlapMm: 8,
  cropMarks: true
}

/** Whether what is written straight on this colour has to be light. */
function isDark(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
  return 0.299 * r + 0.587 * g + 0.114 * b < 140
}

/** How many sheets a poster of this size (px) is glued together from. */
function sheets(
  poster: { width: number; height: number },
  { paper, orientation, overlapMm }: Pick<typeof DEFAULTS, 'paper' | 'orientation' | 'overlapMm'>
): { cols: number; rows: number; pages: number } {
  const [short, long] = PAPERS[paper]
  const [width, height] = orientation === 'portrait' ? [short, long] : [long, short]
  const along = (px: number, sheetMm: number): number =>
    Math.max(1, Math.ceil((px / PX_PER_MM - sheetMm) / Math.max(1, sheetMm - overlapMm)) + 1)
  const [cols, rows] = [along(poster.width, width), along(poster.height, height)]
  return { cols, rows, pages: cols * rows }
}

function peopleOf(root: PedigreeCouple): Set<string> {
  const ids = new Set<string>()
  const seen = new Set<PedigreeCouple>()
  const visit = (couple: PedigreeCouple | null): void => {
    if (!couple || seen.has(couple)) return
    seen.add(couple)
    for (const person of [couple.primary, couple.partner]) if (person) ids.add(person.id)
    visit(couple.fatherParents)
    visit(couple.motherParents)
    couple.descendants.forEach(visit)
  }
  visit(root)
  return ids
}

/** The pictures of these people, ready to be put into the drawing. */
async function portraits(ids: Iterable<string>): Promise<Map<string, string>> {
  const { peopleById } = useAppStore.getState()
  const pictures = await Promise.all(
    [...ids].map(async (id) => {
      const photoId = peopleById.get(id)?.profilePhotoId
      const url = photoId && (await window.api.documents.dataUrl(photoId))
      return url ? ([id, url] as const) : null
    })
  )
  return new Map(pictures.filter((p) => p !== null))
}

/** Saves the tree around the starting person as a poster: cards or a fan. */
export function ExportTreeDialog({
  open,
  onOpenChange,
  fan: showsFan,
  rootId,
  rootFamilyId,
  fanGenerations
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Whether the page shows the fan now: what is offered first. */
  fan: boolean
  rootId?: string
  rootFamilyId?: string
  fanGenerations: number
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const look = usePedigreeSettings()
  const [options, setOptions] = useState(DEFAULTS)
  const set = (patch: Partial<typeof DEFAULTS>): void => setOptions((current) => ({ ...current, ...patch }))
  const [title, setTitle] = useState(t('export.defaultTitle'))
  const [fan, setFan] = useState(showsFan)
  const [rings, setRings] = useState(fanGenerations)
  const [couples, setCouples] = useState<PedigreeCouple | null>(null)
  const [ancestors, setAncestors] = useState<TreeNodeDatum | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setFan(showsFan)
    setRings(fanGenerations)
  }, [open, showsFan, fanGenerations])

  useEffect(() => {
    if (!open) return
    let current = true
    void window.api.tree.pedigree(rootId, rootFamilyId).then((root) => current && setCouples(root))
    void window.api.tree.build(rootId, 'ancestors').then(([root]) => current && setAncestors(root ?? null))
    return () => {
      current = false
    }
  }, [open, rootId, rootFamilyId])

  /** Null while the tree is loading, or when there is nobody in it. */
  const draw = (pictures?: Map<string, string>, fontCss = ''): ReturnType<typeof wrapPoster> | null => {
    const dark = isDark(options.background)
    const content: ExportContent = {
      photos: !!pictures,
      avatars: pictures ?? new Map(),
      dates: options.dates,
      places: options.places,
      docs: options.docs,
      hideLiving: options.hideLiving,
      livingLabel: t('export.living'),
      deceasedLabel: t('export.deceased'),
      childrenLabel: t('person.children'),
      title: title.trim(),
      subtitle: '',
      footerRight: `TreeMonk · ${new Date().toLocaleDateString()}`,
      legend: {
        male: t('export.male'),
        female: t('export.female'),
        unknown: t('export.unknown'),
        docs: t('export.docsLegend')
      },
      accent: look.accent.startsWith('#') ? look.accent : '#475569',
      ink: dark ? '#f4f4f5' : PRINT.ink,
      muted: dark ? '#a1a1aa' : PRINT.muted,
      border: dark ? '#52525b' : PRINT.border,
      fanFontFamily: look.fanFont === 'system' ? undefined : chartFontFamily(look.fanFont),
      fanColorMode: look.fanColorMode,
      fanFontFaceCss: fontCss
    }
    if (fan) return ancestors && wrapPoster(content, buildFanTreeSvg(ancestors, rings, content))
    if (!couples) return null
    const { colGap, rowGap } = look
    const generations = { ancGenerations: options.ancestors, descGenerations: options.descendants }
    return wrapPoster(content, buildPedigreeTreeSvg(couples, { colGap, rowGap, ...generations }, content))
  }

  // Pictures do not change the size, so the estimate does without them.
  const size = useMemo(
    () => (open ? draw() : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, couples, ancestors, fan, rings, options, title, look]
  )

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      const pictures = !fan && options.photos && couples ? await portraits(peopleOf(couples)) : undefined
      // The font travels in the file, so that the fan looks the same everywhere.
      const poster = draw(pictures, fan && look.fanFont !== 'system' ? await chartFontFaceCss(look.fanFont) : '')
      if (!poster) return
      const { background, format, pdfLayout, paper, orientation, overlapMm, cropMarks } = options
      const saved = await window.api.tree.exportImage({
        ...poster,
        background,
        format,
        pdfLayout,
        paper,
        orientation,
        overlapMm,
        cropMarks,
        fileName: `treemonk-${fan ? 'fan' : 'pedigree'}`
      })
      if (!saved) return
      toast.success(t('export.done', { pages: saved.pages, path: saved.path }))
      onOpenChange(false)
    } catch (error) {
      toast.error(t('export.failed', { error: String(error) }))
    } finally {
      setBusy(false)
    }
  }

  const tick = (key: 'photos' | 'dates' | 'places' | 'docs' | 'hideLiving' | 'cropMarks', label: string): JSX.Element => (
    <Check label={t(label)} checked={options[key]} onChange={(on) => set({ [key]: on })} />
  )
  const tiled = options.format === 'pdf' && options.pdfLayout === 'tiled'

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-w-xl">
        <DialogHeader icon={Printer} title={t('export.title')} note={t('export.subtitle')} />

        <Field label={t('export.titleField')}>
          <Input
            aria-label={t('export.titleField')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('export.defaultTitle')}
          />
        </Field>

        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          <Field label={t('export.mode')}>
            <Segmented
              fill
              aria-label={t('export.mode')}
              value={fan ? 'fan' : 'cards'}
              onChange={(shape) => setFan(shape === 'fan')}
              options={[
                { value: 'cards', label: t('tree.viewLandscape') },
                { value: 'fan', label: t('tree.viewFan') }
              ]}
            />
          </Field>
          <Field label={t('export.format')}>
            <Segmented
              fill
              aria-label={t('export.format')}
              value={options.format}
              onChange={(format) => set({ format })}
              options={[
                { value: 'pdf', label: 'PDF' },
                { value: 'svg', label: 'SVG' }
              ]}
            />
          </Field>
          {fan ? (
            <SliderRow label={sentenceCase(t('tree.generations'), i18n.language)} value={rings} min={2} max={13} onChange={setRings} />
          ) : (
            <>
              <SliderRow
                label={t('export.ancGenerations')}
                value={options.ancestors}
                min={1}
                max={20}
                onChange={(n) => set({ ancestors: n })}
              />
              <SliderRow
                label={t('export.descGenerations')}
                value={options.descendants}
                min={0}
                max={8}
                onChange={(n) => set({ descendants: n })}
              />
            </>
          )}
        </div>

        <Field label={t('export.include')}>
          <div className="grid grid-cols-2 gap-x-6">
            {!fan && tick('photos', 'export.photos')}
            {tick('dates', 'export.datesLabel')}
            {!fan && tick('places', 'export.places')}
            {!fan && tick('docs', 'export.docsLabel')}
            {tick('hideLiving', 'export.hideLiving')}
          </div>
        </Field>

        <Swatches
          label={t('export.background')}
          options={BACKGROUNDS}
          value={options.background}
          onChange={(background) => set({ background })}
        />

        {options.format === 'pdf' && (
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-border/60 pt-4">
            <Field label={t('export.pdfLayout')}>
              <Segmented
                fill
                aria-label={t('export.pdfLayout')}
                value={options.pdfLayout}
                onChange={(pdfLayout) => set({ pdfLayout })}
                options={[
                  { value: 'tiled', label: t('export.tiled') },
                  { value: 'single', label: t('export.singlePage') }
                ]}
              />
            </Field>
            {tiled && (
              <>
                <Field label={t('export.paper')}>
                  <div className="flex gap-2">
                    <Select
                      label={t('export.paper')}
                      value={options.paper}
                      onChange={(paper) => set({ paper })}
                      options={(Object.keys(PAPERS) as ExportPaper[]).map((value) => ({ value, label: value }))}
                    />
                    <Select
                      className="flex-1"
                      label={t('export.orientation')}
                      value={options.orientation}
                      onChange={(orientation) => set({ orientation })}
                      options={[
                        { value: 'landscape', label: t('export.landscape') },
                        { value: 'portrait', label: t('export.portrait') }
                      ]}
                    />
                  </div>
                </Field>
                <SliderRow
                  label={t('export.overlap')}
                  value={options.overlapMm}
                  min={0}
                  max={30}
                  step={2}
                  format={(mm) => `${mm} mm`}
                  onChange={(overlapMm) => set({ overlapMm })}
                />
                <div className="self-end">{tick('cropMarks', 'export.cropMarks')}</div>
              </>
            )}
          </div>
        )}

        <DialogFooter className="items-center">
          <p className="mr-auto text-[13px] tabular-nums text-muted-foreground">
            {size
              ? t('export.estSize', { w: formatNumber(toMm(size.width)), h: formatNumber(toMm(size.height)) })
              : t('export.computing')}
            {size && tiled && ` · ${t('export.estTiles', sheets(size, options))}`}
          </p>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button disabled={!size} busy={busy} onClick={() => void save()}>
            {t('export.action')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
