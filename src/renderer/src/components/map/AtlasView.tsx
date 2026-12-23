import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Compass, Footprints, Landmark, Locate, MapPin, Minus, Plus, SlidersHorizontal } from 'lucide-react'
import maplibregl, { type GeoJSONSource, type Map as MapLibre, type PaddingOptions } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { EmptyState } from '@/components/common/EmptyState'
import { PersonField } from '@/components/common/PersonField'
import { useScopedPeople } from '@/components/common/ScopePicker'
import { CanvasBar, CanvasFoot, GroupedTool, ToolButton, ToolGroup } from '@/components/layout/Canvas'
import { Button } from '@/components/ui/button'
import { isWeb } from '@/lib/demo'
import { BRANCH_COLOR, lifeOrder, type MigMeeting } from '@/lib/migration'
import { cn, yearOf } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useAtlasSettings } from '@/store/useAtlasSettings'
import { useTheme } from '@/store/useTheme'
import type { AtlasPoint } from '@shared/types'
import { basemapFor, localizeLabels, showYear } from './basemap'
import { eventFeatures, journeyFeatures, NO_FEATURES, pathFeatures, type MigrationFrame } from './features'
import { JourneyPanel } from './JourneyPanel'
import { CLICKABLE, drawScene, showFrame, walkRoute } from './layers'
import { MapPanel } from './MapPanel'
import { MeetingsPanel, MigrationBar } from './MigrationTools'
import { PlacesManagerDialog } from './PlacesManagerDialog'
import { openPopup } from './popup'
import { useMigration } from './useMigration'

const TILT = 60
/** For whoever has only a year of death: about when they were born. */
const TYPICAL_AGE = 60
const NOWHERE: AtlasPoint[] = []

/** Where nearly everything happened: without the few who went overseas. */
function heartland(points: readonly AtlasPoint[]): AtlasPoint[] {
  const middle = (of: 'lat' | 'lon'): [number, number] => {
    const sorted = points.map((p) => p[of]).sort((a, b) => a - b)
    const cut = Math.floor(sorted.length * 0.03)
    return [sorted[cut], sorted[sorted.length - 1 - cut]]
  }
  const [south, north] = middle('lat')
  const [west, east] = middle('lon')
  return points.filter((p) => p.lat >= south && p.lat <= north && p.lon >= west && p.lon <= east)
}

/**
 * The map: every event with a known place, on a modern or a period map.
 *
 * With one person chosen it shows only their life, stop by stop; the migration plays
 * how their ancestors moved. Whatever lies over the basemap is drawn by `layers.ts`
 * from the data `features.ts` makes; here is what is shown, and when.
 */
export function AtlasView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const dark = useTheme((s) => s.theme) === 'dark'
  const people = useAppStore((s) => s.people)
  const settings = useAtlasSettings()
  const basemap = basemapFor(settings, dark)
  const historical = basemap.key === 'historical'
  const pitch = settings.mode === '3d' ? TILT : 0

  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibre | null>(null)
  /** How many basemaps have loaded; what lies over them goes with each. */
  const [loaded, setLoaded] = useState(0)

  const [points, setPoints] = useState<AtlasPoint[]>()
  const [focusId, setFocusId] = useState<string>()
  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth >= 1280)
  const [meetingsOpen, setMeetingsOpen] = useState(false)
  const [placesOpen, setPlacesOpen] = useState(false)
  const [geocoding, setGeocoding] = useState<{ done: number; total: number } | null>(null)

  const loadPoints = useCallback(
    () =>
      window.api.atlas
        .points()
        .catch(() => NOWHERE)
        .then(setPoints),
    []
  )
  useEffect(() => void loadPoints(), [loadPoints, people])
  const events = points ?? NOWHERE

  const years = useMemo(() => {
    let min = Infinity
    let max = -Infinity
    for (const { year } of events) {
      if (!year) continue
      min = Math.min(min, year)
      max = Math.max(max, year)
    }
    return min <= max ? { min, max } : { min: 1700, max: new Date().getFullYear() }
  }, [events])
  const from = settings.yearFrom ?? years.min
  const to = settings.yearTo ?? years.max

  // Somebody's profile asks for them. Which map they want to see was chosen there; the
  // period map is set to the world they were born into.
  const asked = useAppStore((s) => s.mapFocusNonce)
  const answered = useRef(0)
  useEffect(() => {
    if (asked === answered.current) return
    answered.current = asked
    const { mapFocusPersonId, peopleById } = useAppStore.getState()
    const person = mapFocusPersonId ? peopleById.get(mapFocusPersonId) : undefined
    if (!person) return
    setFocusId(person.id)
    const born = Number(yearOf(person.birthDate))
    const died = Number(yearOf(person.deathDate))
    const atlas = useAtlasSettings.getState()
    if (atlas.basemap === 'historical' && (born || died))
      atlas.set({ yearFrom: null, yearTo: born || died - TYPICAL_AGE })
  }, [asked])

  // The migration's frames go straight to the map; the period map follows in steps.
  const yearOnMap = useRef(0)
  const showMigration = useCallback(
    (frame: MigrationFrame, year: number) => {
      const map = mapRef.current
      if (!map?.getStyle()) return
      showFrame(map, frame)
      if (!historical || Math.abs(year - yearOnMap.current) < 2) return
      yearOnMap.current = year
      showYear(map, year)
    },
    [historical]
  )
  const migration = useMigration(events, showMigration)
  const meetings = useRef<readonly MigMeeting[]>([])
  meetings.current = migration.data?.meetings ?? []

  const scoped = useScopedPeople(settings.scope, settings.spouses)
  const visible = useMemo(() => {
    if (migration.on) return NOWHERE
    const inScope = settings.scope === 'all' ? null : new Set(scoped.people.map((p) => p.id))
    return events.filter((event) => {
      if (!settings.kinds[event.kind] || (inScope && !inScope.has(event.personId))) return false
      // One person's whole life is shown, whatever years the map is set to.
      if (focusId) return event.personId === focusId
      return !event.year || (event.year >= from && event.year <= to)
    })
  }, [events, migration.on, settings.scope, settings.kinds, scoped, focusId, from, to])
  const life = useMemo(
    () => (focusId ? lifeOrder(events.filter((event) => event.personId === focusId)) : NOWHERE),
    [events, focusId]
  )

  const scene = useMemo(() => {
    const lives = new Map<string, AtlasPoint[]>()
    if (settings.showPaths && !focusId)
      for (const event of visible) lives.set(event.personId, [...(lives.get(event.personId) ?? []), event])
    return {
      events: eventFeatures(visible),
      paths: lives.size ? pathFeatures([...lives.values()].map(lifeOrder)) : NO_FEATURES,
      journey: journeyFeatures(life),
      markers: settings.showMarkers,
      heat: settings.showHeat,
      cluster: settings.cluster && !focusId,
      threeD: settings.mode === '3d',
      dark
    }
  }, [
    visible,
    life,
    focusId,
    settings.showPaths,
    settings.showMarkers,
    settings.showHeat,
    settings.cluster,
    settings.mode,
    dark
  ])

  // --- the map itself ---

  useEffect(() => {
    const map = new maplibregl.Map({
      container: container.current!,
      style: basemap.style,
      center: [15, 48],
      zoom: 4,
      pitch,
      maxPitch: 72,
      // The licences of the maps want their credits in sight, not behind a button.
      attributionControl: { compact: false }
    })
    mapRef.current = map
    map.on('style.load', () => setLoaded((n) => n + 1))

    map.on('click', CLICKABLE.group, ({ features }) => {
      const group = features?.[0]
      if (!group) return
      const center = (group.geometry as GeoJSON.Point).coordinates as [number, number]
      void (map.getSource('atlas-events') as GeoJSONSource)
        .getClusterExpansionZoom(group.properties.cluster_id)
        .then((zoom) => map.easeTo({ center, zoom: zoom + 0.5 }))
    })
    map.on('click', CLICKABLE.event, ({ features = [], lngLat }) => {
      const here = features.map((f) => f.properties).sort((a, b) => Number(a.year) - Number(b.year))
      openPopup(
        map,
        lngLat,
        here[0]?.place ?? '',
        here.map(({ color, personName, year, personId }) => ({
          color,
          text: year ? `${personName} · ${year}` : personName,
          onClick: () => useAppStore.getState().selectPerson(personId)
        }))
      )
    })
    map.on('click', CLICKABLE.meeting, ({ features, lngLat }) => {
      const meeting = meetings.current[features?.[0]?.properties.index]
      if (!meeting) return
      openPopup(
        map,
        lngLat,
        `${meeting.place} · ${meeting.from}–${meeting.to}`,
        meeting.people.map((p) => ({ color: BRANCH_COLOR[p.branch], text: `${p.personName} · ${p.from}–${p.to}` }))
      )
    })
    for (const layer of Object.values(CLICKABLE)) {
      map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''))
    }
    return () => {
      mapRef.current = null
      try {
        map.remove()
      } catch {
        /* it was still loading; it is gone all the same */
      }
    }
    // Made once; everything it shows later comes through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** The map once it can be drawn on. Until then the effects wait for `loaded`. */
  const drawable = (): MapLibre | null => (mapRef.current?.getStyle() ? mapRef.current : null)

  const shown = useRef(basemap)
  useEffect(() => {
    if (shown.current === basemap) return
    shown.current = basemap
    mapRef.current?.setStyle(basemap.style, { diff: false })
  }, [basemap])

  useEffect(() => {
    const map = drawable()
    if (map) localizeLabels(map, i18n.language)
  }, [i18n.language, loaded])

  // Its frame at the moment the map is drawn; the later ones come from the clock.
  const frame = useRef(migration.frame)
  frame.current = migration.frame
  useEffect(() => {
    const map = drawable()
    if (map) drawScene(map, { ...scene, migration: frame.current(), font: shown.current.font })
  }, [scene, migration.data, loaded])

  useEffect(() => {
    const map = drawable()
    if (map && historical && !migration.on) showYear(map, to)
  }, [to, historical, migration.on, loaded])

  const tilted = useRef(pitch)
  useEffect(() => {
    const map = drawable()
    if (!map || tilted.current === pitch) return
    tilted.current = pitch
    map.easeTo(pitch ? { pitch } : { pitch, bearing: 0 })
  }, [pitch, loaded])

  useEffect(() => {
    const map = drawable()
    return map && life.length > 1 ? walkRoute(map) : undefined
  }, [life, loaded])

  // --- what is in view ---

  /** Bring these into the part of the map no panel covers. */
  const bringIntoView = (stops: readonly AtlasPoint[], { maxZoom, animate }: { maxZoom: number; animate: boolean }): void => {
    const map = mapRef.current
    if (!map || !stops.length) return
    const bounds = new maplibregl.LngLatBounds()
    for (const { lon, lat } of stops) bounds.extend([lon, lat])
    const padding: PaddingOptions = { top: 90, bottom: 90, left: focusId ? 380 : 60, right: panelOpen ? 350 : 60 }
    if (map.getContainer().clientWidth - padding.left - padding.right < 200) padding.right = 60
    map.fitBounds(bounds, { padding, maxZoom, animate, pitch, duration: 1000 })
  }

  // The family's homeland as soon as there is something to see; everything, whenever
  // it is asked for.
  const [overviews, setOverviews] = useState(1)
  const overviewed = useRef(0)
  useEffect(() => {
    if (overviewed.current === overviews || !visible.length || focusId) return
    const opening = overviewed.current === 0
    overviewed.current = overviews
    bringIntoView(opening ? heartland(visible) : visible, { maxZoom: 9, animate: !opening })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, focusId, overviews])

  const followed = useRef(NOWHERE)
  useEffect(() => {
    if (!drawable() || followed.current === life) return
    followed.current = life
    bringIntoView(life, { maxZoom: 10, animate: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [life, loaded])

  useEffect(() => {
    const { data } = migration
    if (data) bringIntoView(heartland(events.filter((event) => data.branches.has(event.personId))), { maxZoom: 9, animate: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [migration.data])

  const flyTo = (lon: number, lat: number, zoom: number): void =>
    void mapRef.current?.flyTo({ center: [lon, lat], zoom, duration: 900 })

  const geocode = async (): Promise<void> => {
    setGeocoding({ done: 0, total: 1 })
    const stop = window.api.geo.onGeocodeProgress?.(setGeocoding)
    try {
      await window.api.geo.geocodeAll()
    } finally {
      stop?.()
      setGeocoding(null)
      void loadPoints()
    }
  }

  const playMigration = (on: boolean): void => {
    migration.setOn(on)
    setMeetingsOpen(false)
    if (!on) return
    setFocusId(undefined)
    // Most of what it sets does not concern the migration, and the bar needs the room.
    setPanelOpen(false)
  }

  return (
    <div className={cn('relative h-full w-full overflow-hidden', historical && 'map-vintage')} data-testid="atlas">
      <div ref={container} className="absolute inset-0" />

      <CanvasBar
        end={
          <>
            <ToolButton icon={<Landmark />} title={t('places.manage')} onClick={() => setPlacesOpen(true)}>
              {t('places.manage')}
            </ToolButton>
            <ToolButton
              icon={<SlidersHorizontal />}
              title={t('atlas.controls')}
              pressed={panelOpen}
              onClick={() => setPanelOpen(!panelOpen)}
              data-testid="atlas-controls"
            >
              {t('atlas.controls')}
            </ToolButton>
          </>
        }
      >
        <PersonField
          floating
          label={t('atlas.pickJourney')}
          value={focusId}
          onChange={(id) => {
            playMigration(false)
            setFocusId(id)
          }}
          data-testid="atlas-person"
        />
        <ToolButton
          icon={<Footprints />}
          title={t('atlas.mig.title')}
          pressed={migration.on}
          onClick={() => playMigration(!migration.on)}
          data-testid="atlas-migration"
        >
          {t('atlas.mig.title')}
        </ToolButton>
      </CanvasBar>

      {panelOpen && <MapPanel points={events} years={years} onClose={() => setPanelOpen(false)} />}
      {focusId && (
        <JourneyPanel
          life={life}
          onPick={({ lon, lat }) => flyTo(lon, lat, 10)}
          onClose={() => setFocusId(undefined)}
        />
      )}
      {migration.data && meetingsOpen && (
        <MeetingsPanel
          meetings={migration.data.meetings}
          onPick={({ lon, lat, from: since, to: until }) => {
            migration.setYear(Math.min(until, Math.max(since, migration.year)))
            flyTo(lon, lat, 9)
          }}
          onClose={() => setMeetingsOpen(false)}
        />
      )}

      <CanvasFoot
        end={
          <ToolGroup>
            <GroupedTool
              icon={<Compass />}
              title={t('atlas.north')}
              onClick={() => mapRef.current?.easeTo({ bearing: 0, pitch })}
            />
            <GroupedTool
              icon={<Locate />}
              title={t('atlas.showAll')}
              onClick={() => {
                setFocusId(undefined)
                setOverviews((n) => n + 1)
              }}
            />
            <GroupedTool icon={<Minus />} title={t('documents.zoomOut')} onClick={() => mapRef.current?.zoomOut()} />
            <GroupedTool icon={<Plus />} title={t('documents.zoomIn')} onClick={() => mapRef.current?.zoomIn()} />
          </ToolGroup>
        }
      >
        {migration.on && (
          <MigrationBar
            migration={migration}
            meetingsOpen={meetingsOpen}
            onMeetings={setMeetingsOpen}
            onClose={() => playMigration(false)}
          />
        )}
      </CanvasFoot>

      {points?.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
          <div className="glass-strong pointer-events-auto flex w-96 rounded-3xl">
            <EmptyState
              icon={MapPin}
              title={t('atlas.emptyTitle')}
              note={people.length > 0 && t(isWeb() ? 'webLocal.desktopOnlyToast' : 'atlas.emptyHint')}
            >
              {people.length > 0 && !isWeb() && (
                <Button busy={!!geocoding} onClick={() => void geocode()}>
                  <MapPin />
                  {geocoding ? `${geocoding.done} / ${geocoding.total}` : t('atlas.geocode')}
                </Button>
              )}
            </EmptyState>
          </div>
        </div>
      )}

      <PlacesManagerDialog open={placesOpen} onOpenChange={setPlacesOpen} />
    </div>
  )
}
