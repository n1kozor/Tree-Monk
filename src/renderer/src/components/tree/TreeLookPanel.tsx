import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { RotateCcw } from 'lucide-react'
import { FloatingPanel, PanelGroup } from '@/components/layout/Canvas'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/label'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { percent, SliderRow } from '@/components/ui/slider'
import { Swatches } from '@/components/ui/swatches'
import { SwitchRow } from '@/components/ui/switch'
import { CHART_FONTS, chartFontFamily, ensureChartFont, type FontCategory } from '@/lib/chartFonts'
import {
  CANVAS_BACKGROUNDS,
  CARD_BACKGROUNDS,
  CARD_BORDERS,
  PEDIGREE_ACCENTS,
  usePedigreeSettings,
  type FanColorMode,
  type FanSweep,
  type TreeViewKind
} from '@/store/usePedigreeSettings'

/** The settings a slider sets, with the range that still looks like a tree. */
const RANGES = {
  colGap: { label: 'tree.colSpacing', min: 240, max: 520, step: 4 },
  rowGap: { label: 'tree.rowSpacing', min: 140, max: 320, step: 2 },
  connectorWidth: { label: 'tree.connectorWidth', min: 1, max: 5, step: 0.5 },
  connectorOpacity: { label: 'tree.connectorOpacity', min: 0.15, max: 1, step: 0.05, format: percent },
  cardBorderWidth: { label: 'tree.cardBorderWidth', min: 0, max: 4, step: 0.5 },
  cardRadius: { label: 'tree.cardRadius', min: 0, max: 24, step: 1 },
  contrast: { label: 'tree.contrast', min: 0.7, max: 1.5, step: 0.05, format: percent },
  brightness: { label: 'tree.brightness', min: 0.6, max: 1.4, step: 0.05, format: percent },
  saturation: { label: 'tree.saturation', min: 0, max: 2, step: 0.05, format: percent },
  sepia: { label: 'tree.vintage', min: 0, max: 1, step: 0.05, format: percent }
} as const

function Slide({ of }: { of: keyof typeof RANGES }): JSX.Element {
  const { t } = useTranslation()
  const value = usePedigreeSettings((s) => s[of])
  const set = usePedigreeSettings((s) => s.set)
  const { label, ...range } = RANGES[of]
  return <SliderRow label={t(label)} value={value} onChange={(next) => set({ [of]: next })} {...range} />
}

/** How the names on the cards are written. */
function NameWeight(): JSX.Element {
  const { t } = useTranslation()
  const look = usePedigreeSettings()
  return (
    <Field label={t('tree.labelStrength')}>
      <Segmented
        size="sm"
        fill
        value={look.labelStrength}
        onChange={(labelStrength) => look.set({ labelStrength })}
        options={[
          { value: 'normal', label: t('tree.labelNormal') },
          { value: 'bold', label: t('tree.labelBold') },
          { value: 'strong', label: t('tree.labelStrong') }
        ]}
      />
    </Field>
  )
}

function CardsLook(): JSX.Element {
  const { t } = useTranslation()
  const look = usePedigreeSettings()
  return (
    <>
      <PanelGroup title={t('tree.spacing')}>
        <Slide of="colGap" />
        <Slide of="rowGap" />
      </PanelGroup>
      <PanelGroup title={t('tree.lines')}>
        <Swatches
          label={t('tree.accent')}
          options={PEDIGREE_ACCENTS}
          value={look.accent}
          onChange={(accent) => look.set({ accent })}
        />
        <Slide of="connectorWidth" />
        <Slide of="connectorOpacity" />
      </PanelGroup>
      <PanelGroup title={t('tree.cards')}>
        <NameWeight />
        <Swatches
          label={t('tree.cardBg')}
          options={CARD_BACKGROUNDS}
          value={look.cardBg}
          onChange={(cardBg) => look.set({ cardBg })}
        />
        <Swatches
          label={t('tree.cardBorder')}
          options={CARD_BORDERS}
          value={look.cardBorder}
          onChange={(cardBorder) => look.set({ cardBorder })}
        />
        <Slide of="cardBorderWidth" />
        <Slide of="cardRadius" />
        <SwitchRow
          label={t('tree.cardShadow')}
          checked={look.cardShadow}
          onChange={(cardShadow) => look.set({ cardShadow })}
        />
      </PanelGroup>
      <PanelGroup title={t('tree.canvasBg')}>
        <Swatches
          label={t('ctx.color')}
          options={CANVAS_BACKGROUNDS}
          value={look.background}
          onChange={(background) => look.set({ background })}
        />
        <Slide of="contrast" />
        <Slide of="brightness" />
        <Slide of="saturation" />
        <Slide of="sepia" />
      </PanelGroup>
    </>
  )
}

const SWEEPS: readonly FanSweep[] = [360, 270, 180]
const FAN_COLORS: readonly FanColorMode[] = ['sex', 'generation', 'country', 'mono']
const FONT_KINDS: readonly FontCategory[] = ['sans', 'serif', 'script', 'display']

function FanLook(): JSX.Element {
  const { t } = useTranslation()
  const look = usePedigreeSettings()
  // The sample below the list is to be written in the font itself.
  useEffect(() => void ensureChartFont(look.fanFont), [look.fanFont])
  return (
    <PanelGroup className="space-y-4">
      <Field label={t('tree.fanSweep')}>
        <Segmented
          fill
          value={look.fanSweep}
          onChange={(fanSweep) => look.set({ fanSweep })}
          options={SWEEPS.map((value) => ({ value, label: `${value}°` }))}
        />
      </Field>
      <Field label={t('tree.fanColors')}>
        <Select
          className="w-full"
          label={t('tree.fanColors')}
          value={look.fanColorMode}
          onChange={(fanColorMode) => look.set({ fanColorMode })}
          options={FAN_COLORS.map((value) => ({ value, label: t(`tree.fanColor_${value}`) }))}
        />
      </Field>
      {look.fanColorMode === 'mono' && (
        <Swatches
          label={t('tree.accent')}
          options={PEDIGREE_ACCENTS}
          value={look.accent}
          onChange={(accent) => look.set({ accent })}
        />
      )}
      <Field label={t('tree.fanFont')}>
        <Select
          className="w-full"
          label={t('tree.fanFont')}
          value={look.fanFont}
          onChange={(fanFont) => look.set({ fanFont })}
          options={FONT_KINDS.flatMap((kind) =>
            CHART_FONTS.filter((font) => font.category === kind).map((font) => ({
              value: font.key,
              label: font.label,
              group: t(`tree.fontCat_${kind}`)
            }))
          )}
        />
        <p className="truncate pt-1 text-base" style={{ fontFamily: chartFontFamily(look.fanFont) }}>
          Árvíztűrő · 1850
        </p>
      </Field>
      <SwitchRow
        label={t('tree.fanYears')}
        checked={look.fanShowYears}
        onChange={(fanShowYears) => look.set({ fanShowYears })}
      />
    </PanelGroup>
  )
}

/** What the drawing looks like; remembered from one start to the next. */
export function TreeLookPanel({
  view,
  onClose
}: {
  view: Exclude<TreeViewKind, 'whole'>
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const reset = usePedigreeSettings((s) => s.reset)
  return (
    <FloatingPanel
      title={t('tree.displaySettings')}
      onClose={onClose}
      actions={
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground"
          onClick={reset}
          title={t('tree.resetLook')}
        >
          <RotateCcw />
        </Button>
      }
    >
      {view === 'fan' && <FanLook />}
      {(view === 'landscape' || view === 'portrait') && <CardsLook />}
      {view === 'descendants' && (
        <PanelGroup>
          <NameWeight />
        </PanelGroup>
      )}
    </FloatingPanel>
  )
}
