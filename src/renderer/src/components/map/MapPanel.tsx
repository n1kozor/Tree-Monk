import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { MapPin, Mountain } from 'lucide-react'
import { ScopePicker } from '@/components/common/ScopePicker'
import { FloatingPanel, PanelGroup } from '@/components/layout/Canvas'
import { Check } from '@/components/ui/check'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { RangeSlider } from '@/components/ui/slider'
import { SwitchRow } from '@/components/ui/switch'
import { EVENT_KINDS, EVENTS } from '@/lib/eventLook'
import { useAtlasSettings, type AtlasBasemap } from '@/store/useAtlasSettings'
import type { AtlasKind, AtlasPoint } from '@shared/types'

const BASEMAPS: readonly AtlasBasemap[] = ['auto', 'light', 'dark', 'historical']
/** Buildings and mountains are there on one modern map only. */
const BASEMAPS_3D: readonly AtlasBasemap[] = ['auto', 'historical']

/** Which map, and what of the tree is on it. */
export function MapPanel({
  points,
  years,
  onClose
}: {
  points: readonly AtlasPoint[]
  /** The first and the last year there is anything of. */
  years: { min: number; max: number }
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const map = useAtlasSettings()
  const from = map.yearFrom ?? years.min
  const to = map.yearTo ?? years.max
  const basemaps = map.mode === '3d' ? BASEMAPS_3D : BASEMAPS
  const counts = useMemo(() => {
    const counted = new Map<AtlasKind, number>()
    for (const { kind } of points) counted.set(kind, (counted.get(kind) ?? 0) + 1)
    return counted
  }, [points])

  return (
    <FloatingPanel title={t('atlas.controls')} onClose={onClose} data-testid="atlas-panel">
      <PanelGroup title={t('nav.map')}>
        <Segmented
          fill
          value={map.mode}
          onChange={(mode) => map.set({ mode })}
          options={[
            { value: 'flat', label: t('atlas.flat'), icon: <MapPin className="h-3.5 w-3.5" /> },
            { value: '3d', label: t('atlas.threeD'), icon: <Mountain className="h-3.5 w-3.5" /> }
          ]}
        />
        <Select
          className="w-full"
          label={t('nav.map')}
          value={basemaps.includes(map.basemap) ? map.basemap : 'auto'}
          onChange={(basemap) => map.set({ basemap })}
          options={basemaps.map((value) => ({ value, label: t(`atlas.base.${value}`) }))}
          data-testid="atlas-basemap"
        />
      </PanelGroup>

      <PanelGroup title={t('atlas.layers')}>
        {/* A heatmap under the markers would not be seen: one takes the other's place. */}
        <SwitchRow
          label={t('atlas.markers')}
          checked={map.showMarkers}
          onChange={(on) => map.set(on ? { showMarkers: true, showHeat: false } : { showMarkers: false })}
        />
        <SwitchRow
          label={t('atlas.clustering')}
          checked={map.cluster && map.showMarkers}
          disabled={!map.showMarkers}
          onChange={(cluster) => map.set({ cluster })}
        />
        <SwitchRow
          label={t('atlas.heatmap')}
          checked={map.showHeat}
          onChange={(on) => map.set({ showHeat: on, showMarkers: !on })}
        />
        <SwitchRow
          label={t('atlas.paths')}
          checked={map.showPaths}
          onChange={(showPaths) => map.set({ showPaths })}
        />
      </PanelGroup>

      <PanelGroup title={t('atlas.events')}>
        <div className="grid grid-cols-2 gap-x-2">
          {EVENT_KINDS.map((kind) => {
            const { icon: Icon, color } = EVENTS[kind]
            return (
              <span key={kind} title={`${t(`atlas.kind.${kind}`)}: ${counts.get(kind) ?? 0}`}>
                <Check
                  label={
                    <span className="flex items-center gap-1.5">
                      <Icon className="h-3.5 w-3.5 shrink-0" style={{ color }} />
                      <span className="truncate">{t(`atlas.kind.${kind}`)}</span>
                    </span>
                  }
                  checked={map.kinds[kind]}
                  onChange={(on) => map.setKind(kind, on)}
                  data-testid={`atlas-kind-${kind}`}
                />
              </span>
            )
          })}
        </div>
      </PanelGroup>

      <PanelGroup
        title={t('atlas.time')}
        aside={
          <span className="text-[13px] font-medium tabular-nums">
            {from}–{to}
          </span>
        }
      >
        <RangeSlider
          label={t('atlas.time')}
          min={years.min}
          max={years.max}
          from={from}
          to={to}
          onChange={(yearFrom, yearTo) =>
            // An end left where it is stays open for what comes later.
            map.set({
              yearFrom: yearFrom === from ? map.yearFrom : yearFrom,
              yearTo: yearTo === to ? map.yearTo : yearTo
            })
          }
        />
        {(map.yearFrom !== null || map.yearTo !== null) && (
          <button
            type="button"
            onClick={() => map.set({ yearFrom: null, yearTo: null })}
            className="text-xs font-medium text-primary hover:underline"
          >
            {t('atlas.allTime')}
          </button>
        )}
      </PanelGroup>

      <PanelGroup title={t('gedcom.exportScope')}>
        <ScopePicker
          narrow
          value={map.scope}
          onChange={(scope) => map.set({ scope })}
          spouses={map.spouses}
          onSpousesChange={(spouses) => map.set({ spouses })}
        />
      </PanelGroup>
    </FloatingPanel>
  )
}
