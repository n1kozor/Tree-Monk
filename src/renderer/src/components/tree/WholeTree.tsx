import { memo, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CircleAlert, Maximize } from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'
import { CANVAS_INSET, CanvasFoot, FloatingPanel, PanelGroup, ToolButton, ToolGroup } from '@/components/layout/Canvas'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { SwitchRow } from '@/components/ui/switch'
import { browserTextMeasure } from '@/lib/familyTemplates'
import { loadTemplateFont, TEMPLATE_FONTS, type LoadedTemplateFont, type TemplateFontId } from '@/lib/templateFonts'
import { formatNumber } from '@/lib/utils'
import type { WholeLayout } from '@/lib/wholeTree'
import { wholeTreeSvg } from '@/lib/wholeTreeSvg'
import { useAppStore } from '@/store/useAppStore'
import type { Family, Person } from '@shared/types'
import { PanZoom } from './PanZoom'
import { WholeTreePrintDialog } from './WholeTreePrintDialog'

type Direction = 'TB' | 'LR' | 'compact'
const DIRECTIONS: readonly { value: Direction; label: string }[] = [
  { value: 'TB', label: 'whole.vertical' },
  { value: 'LR', label: 'whole.horizontal' },
  { value: 'compact', label: 'whole.compact' }
]
const COLUMNS = ['12', '18', '24', '36', '48'] as const

/** Where everybody goes; worked out in a worker, since a big tree takes seconds. */
function useWholeLayout(
  people: Person[],
  families: Family[],
  direction: Direction,
  columns: number,
  attempt: number
): { layout: WholeLayout | null; failed: boolean } {
  const [result, setResult] = useState<{ layout: WholeLayout | null; failed: boolean }>({ layout: null, failed: false })
  useEffect(() => {
    setResult({ layout: null, failed: false })
    const worker = new Worker(new URL('../../lib/wholeTree.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => setResult({ layout: data.layout ?? null, failed: !!data.error })
    worker.onerror = () => setResult({ layout: null, failed: true })
    worker.postMessage({ people: people.map(({ id }) => ({ id })), families, direction, columns })
    return () => worker.terminate()
  }, [people, families, direction, columns, attempt])
  return result
}

function useTemplateFont(id: TemplateFontId, attempt: number): { font: LoadedTemplateFont | null; failed: boolean } {
  const [font, setFont] = useState<LoadedTemplateFont | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let current = true
    setFont(null)
    setFailed(false)
    loadTemplateFont(id)
      .then((loaded) => current && setFont(loaded))
      .catch(() => current && setFailed(true))
    return () => {
      current = false
    }
  }, [id, attempt])
  return { font, failed }
}

const Artwork = memo(function Artwork({ svg, onPerson }: { svg: string; onPerson: (id: string) => void }): JSX.Element {
  return (
    <div
      data-testid="whole-art"
      onDoubleClick={(e) => {
        const id = (e.target as Element).closest('[data-person]')?.getAttribute('data-person')
        if (!id) return
        e.stopPropagation()
        onPerson(id)
      }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
})

/** Everybody there is, on one sheet — also those without any relation to the others. */
export function WholeTree({
  found,
  lookOpen,
  onLookClose,
  printOpen,
  onPrintOpenChange
}: {
  /** The person to go to; another `nonce` goes there again. */
  found: { id: string; nonce: number } | null
  lookOpen: boolean
  onLookClose: () => void
  printOpen: boolean
  onPrintOpenChange: (open: boolean) => void
}): JSX.Element {
  const { t } = useTranslation()
  const people = useAppStore((s) => s.people)
  const families = useAppStore((s) => s.families)
  const selectPerson = useAppStore((s) => s.selectPerson)
  const [direction, setDirection] = useState<Direction>('TB')
  const [columns, setColumns] = useState<(typeof COLUMNS)[number]>('24')
  const [fontId, setFontId] = useState<TemplateFontId>('lora')
  const [dates, setDates] = useState(true)
  const [places, setPlaces] = useState(false)
  const [hideLiving, setHideLiving] = useState(false)
  const [title, setTitle] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [refit, setRefit] = useState(0)

  const { layout, failed: layoutFailed } = useWholeLayout(people, families, direction, Number(columns), attempt)
  const { font, failed: fontFailed } = useTemplateFont(fontId, attempt)
  const failed = layoutFailed || fontFailed
  const compact = direction === 'compact'
  const artwork = useMemo(
    () =>
      layout && font
        ? wholeTreeSvg(layout, people, families, {
            compact,
            title: title.trim() || t('whole.name'),
            dates,
            places,
            hideLiving,
            family: font.family,
            fontCss: font.css,
            t,
            measure: browserTextMeasure(font.family)
          })
        : null,
    [layout, compact, font, people, families, title, dates, places, hideLiving, t]
  )
  const target = found && layout?.nodes.find((n) => n.kind === 'person' && n.refId === found.id)

  return (
    <section data-testid="whole-tree" data-ready={!!artwork && !failed} className="absolute inset-0 flex bg-muted/50">
      {failed ? (
        <EmptyState icon={CircleAlert} title={t('whole.failed')}>
          <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>
            {t('common.retry')}
          </Button>
        </EmptyState>
      ) : !artwork || !layout ? (
        <p role="status" className="m-auto text-[13px] text-muted-foreground">
          {t('whole.loading')}
        </p>
      ) : (
        <>
          <PanZoom
            minScale={0.005}
            focusScale={1}
            fitKey={`${direction}:${layout.width}:${layout.height}:${refit}`}
            contentWidth={layout.width}
            contentHeight={layout.height}
            inset={CANVAS_INSET}
            focusKey={found?.nonce}
            focusX={target ? target.x + target.width / 2 : undefined}
            focusY={target ? target.y + target.height / 2 : undefined}
          >
            <Artwork svg={artwork.svg} onPerson={selectPerson} />
          </PanZoom>
          <CanvasFoot
            end={
              <ToolButton icon={<Maximize />} title={t('templates.fit')} onClick={() => setRefit((n) => n + 1)}>
                {t('templates.fit')}
              </ToolButton>
            }
          >
            <ToolGroup className="px-3 text-[13px] tabular-nums text-muted-foreground">
              {t('whole.summary', {
                people: formatNumber(people.length),
                families: formatNumber(families.length),
                groups: formatNumber(layout.groups.length)
              })}
            </ToolGroup>
          </CanvasFoot>
        </>
      )}

      {lookOpen && (
        <FloatingPanel title={t('tree.displaySettings')} onClose={onLookClose}>
          <PanelGroup>
            <Field label={t('whole.layout')} note={compact && t('whole.columnHint')}>
              <Select
                className="w-full"
                label={t('whole.layout')}
                value={direction}
                onChange={setDirection}
                options={DIRECTIONS.map(({ value, label }) => ({ value, label: t(label) }))}
                data-testid="whole-direction"
              />
            </Field>
            {compact && (
              <Field label={t('whole.columns')}>
                <Select
                  className="w-full"
                  label={t('whole.columns')}
                  value={columns}
                  onChange={setColumns}
                  options={COLUMNS.map((value) => ({ value, label: value }))}
                  data-testid="whole-columns"
                />
              </Field>
            )}
            <Field label={t('templates.font')}>
              <Select
                className="w-full"
                label={t('templates.font')}
                value={fontId}
                onChange={setFontId}
                options={TEMPLATE_FONTS.map(({ id, label }) => ({ value: id, label }))}
                data-testid="whole-font"
              />
            </Field>
          </PanelGroup>
          <PanelGroup>
            <SwitchRow label={t('export.datesLabel')} checked={dates} onChange={setDates} data-testid="whole-dates" />
            <SwitchRow label={t('export.places')} checked={places} onChange={setPlaces} data-testid="whole-places" />
            <SwitchRow
              label={t('export.hideLiving')}
              checked={hideLiving}
              onChange={setHideLiving}
              data-testid="whole-privacy"
            />
          </PanelGroup>
          <PanelGroup className="space-y-2 text-xs leading-[18px] text-muted-foreground">
            <p>{t('whole.hint')}</p>
            {layout && (layout.cyclic || layout.missing > 0) && (
              <p role="status" className="text-amber-700 dark:text-amber-400">
                {t('whole.dataWarning')}
              </p>
            )}
          </PanelGroup>
        </FloatingPanel>
      )}

      <WholeTreePrintDialog
        open={printOpen}
        onOpenChange={onPrintOpenChange}
        layout={layout}
        artwork={failed ? null : artwork}
        title={title}
        onTitleChange={setTitle}
      />
    </section>
  )
}
