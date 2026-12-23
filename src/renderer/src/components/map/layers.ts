import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  LayerSpecification,
  Map as MapLibre,
  SourceSpecification
} from 'maplibre-gl'
import { MEETING_COLOR } from './colors'
import { NO_FEATURES, type Features, type MigrationFrame } from './features'

/** Everything that lies over the basemap. */
export interface Scene {
  events: Features
  paths: Features
  journey: { route: Features; stops: Features }
  /** Instead of the events, while the migration is played. */
  migration: MigrationFrame | null
  markers: boolean
  heat: boolean
  cluster: boolean
  threeD: boolean
  dark: boolean
  /** See {@link Basemap.font}. */
  font: string
}

const WHITE = 'rgba(255,255,255,0.9)'
const ROUND = { 'line-cap': 'round', 'line-join': 'round' } as const
const GROUPED: FilterSpecification = ['has', 'point_count']
const SINGLE: FilterSpecification = ['!', GROUPED]

/** Dashes that seem to walk along the line when shown one after the other. */
const DASHES: number[][] = [
  [0, 4, 3],
  [0.5, 4, 2.5],
  [1, 4, 2],
  [1.5, 4, 1.5],
  [2, 4, 1],
  [2.5, 4, 0.5],
  [3, 4, 0],
  [0, 0.5, 3, 3.5]
]

/** The layers that open something when clicked. */
export const CLICKABLE = { event: 'atlas-event-reach', group: 'atlas-groups', meeting: 'atlas-meetings' }

const layersOf = ({ font, dark, migration }: Scene): LayerSpecification[] => {
  const numbers = { 'text-font': [font], 'text-size': 11, 'text-allow-overlap': true }
  return [
    {
      id: 'atlas-heat',
      type: 'heatmap',
      source: 'atlas-heat',
      paint: {
        'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 4, 18, 10, 34],
        'heatmap-intensity': 0.8,
        'heatmap-opacity': 0.75,
        'heatmap-color': [
          'interpolate',
          ['linear'],
          ['heatmap-density'],
          0,
          'rgba(20,184,166,0)',
          0.25,
          'rgba(20,184,166,0.35)',
          0.5,
          'rgba(16,185,129,0.55)',
          0.75,
          'rgba(245,158,11,0.75)',
          1,
          'rgba(244,63,94,0.9)'
        ]
      }
    },
    {
      id: 'atlas-paths',
      type: 'line',
      source: 'atlas-paths',
      layout: ROUND,
      paint: { 'line-color': '#14b8a6', 'line-width': 1.4, 'line-opacity': 0.35 }
    },
    {
      id: CLICKABLE.group,
      type: 'circle',
      source: 'atlas-events',
      filter: GROUPED,
      paint: {
        'circle-color': '#0d9488',
        'circle-opacity': 0.85,
        'circle-radius': ['step', ['get', 'point_count'], 14, 25, 19, 100, 25],
        'circle-stroke-width': 2,
        'circle-stroke-color': WHITE
      }
    },
    {
      id: 'atlas-group-sizes',
      type: 'symbol',
      source: 'atlas-events',
      filter: GROUPED,
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': [font], 'text-size': 12 },
      paint: { 'text-color': '#ffffff' }
    },
    {
      id: 'atlas-events',
      type: 'circle',
      source: 'atlas-events',
      filter: SINGLE,
      paint: {
        'circle-color': ['get', 'color'],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 5, 10, 7.5],
        'circle-stroke-width': 1.6,
        'circle-stroke-color': WHITE
      }
    },
    // The dots are small; this is how near a click has to be.
    {
      id: CLICKABLE.event,
      type: 'circle',
      source: 'atlas-events',
      filter: SINGLE,
      paint: {
        'circle-color': 'rgba(0,0,0,0)',
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 12, 10, 16]
      }
    },
    {
      id: 'atlas-route',
      type: 'line',
      source: 'atlas-route',
      layout: ROUND,
      paint: {
        'line-width': 3.5,
        'line-gradient': ['interpolate', ['linear'], ['line-progress'], 0, '#10b981', 0.55, '#f59e0b', 1, '#64748b']
      }
    },
    {
      id: 'atlas-route-dash',
      type: 'line',
      source: 'atlas-route',
      layout: { 'line-cap': 'round' },
      paint: { 'line-color': WHITE, 'line-width': 1.6, 'line-dasharray': DASHES[0] }
    },
    {
      id: 'atlas-stops',
      type: 'circle',
      source: 'atlas-stops',
      paint: {
        'circle-color': ['get', 'color'],
        'circle-radius': 11,
        'circle-stroke-width': 2.5,
        'circle-stroke-color': '#ffffff'
      }
    },
    {
      id: 'atlas-stop-numbers',
      type: 'symbol',
      source: 'atlas-stops',
      layout: { 'text-field': ['to-string', ['get', 'n']], ...numbers },
      paint: { 'text-color': '#ffffff' }
    },
    ...(migration
      ? ([
          {
            id: 'atlas-moves',
            type: 'line',
            source: 'atlas-moves',
            layout: ROUND,
            // A move is bold when it happens, and leaves a faint trace.
            paint: {
              'line-color': ['get', 'color'],
              'line-width': ['interpolate', ['linear'], ['get', 'age'], 0, 3.4, 10, 2.2, 40, 1.1],
              'line-opacity': ['interpolate', ['linear'], ['get', 'age'], 0, 0.95, 10, 0.6, 40, 0.22]
            }
          },
          {
            id: CLICKABLE.meeting,
            type: 'circle',
            source: 'atlas-meetings',
            paint: {
              'circle-color': MEETING_COLOR,
              'circle-opacity': 0.18,
              'circle-radius': 15,
              'circle-stroke-width': 2,
              'circle-stroke-color': MEETING_COLOR,
              'circle-stroke-opacity': 0.85
            }
          },
          {
            id: 'atlas-meeting-sizes',
            type: 'symbol',
            source: 'atlas-meetings',
            layout: { 'text-field': ['to-string', ['get', 'count']], ...numbers },
            paint: { 'text-color': dark ? '#e9d5ff' : '#7e22ce' }
          },
          {
            id: 'atlas-people',
            type: 'circle',
            source: 'atlas-people',
            paint: {
              'circle-color': ['get', 'color'],
              'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 4.5, 10, 6.5],
              'circle-stroke-width': 1.4,
              'circle-stroke-color': WHITE
            }
          }
        ] satisfies LayerSpecification[])
      : [])
  ]
}

const sourcesOf = (scene: Scene): Record<string, SourceSpecification> => {
  const geojson = (data: Features, options = {}): SourceSpecification => ({ type: 'geojson', data, ...options })
  return {
    'atlas-heat': geojson(scene.heat ? scene.events : NO_FEATURES),
    'atlas-paths': geojson(scene.paths),
    'atlas-events': geojson(scene.markers ? scene.events : NO_FEATURES, {
      cluster: scene.cluster,
      clusterRadius: 44,
      clusterMaxZoom: 11
    }),
    'atlas-route': geojson(scene.journey.route, { lineMetrics: true }),
    'atlas-stops': geojson(scene.journey.stops),
    ...(scene.migration && {
      'atlas-moves': geojson(scene.migration.moves),
      'atlas-people': geojson(scene.migration.people),
      'atlas-meetings': geojson(scene.migration.meetings)
    })
  }
}

/** Houses in their real height, where the basemap knows it. */
function addBuildings(map: MapLibre, dark: boolean): void {
  const { layers } = map.getStyle()
  const flat = layers.find((layer) => 'source-layer' in layer && layer['source-layer'] === 'building')
  if (!flat || !('source' in flat)) return
  const rising = (property: string): ExpressionSpecification => [
    'interpolate',
    ['linear'],
    ['zoom'],
    13,
    0,
    15.5,
    ['get', property]
  ]
  map.addLayer(
    {
      id: 'atlas-buildings',
      type: 'fill-extrusion',
      source: flat.source,
      'source-layer': 'building',
      minzoom: 13,
      paint: {
        'fill-extrusion-color': [
          'interpolate',
          ['linear'],
          ['get', 'render_height'],
          0,
          dark ? '#2a3550' : '#d9dfec',
          60,
          dark ? '#3c4a72' : '#aeb8d6',
          200,
          dark ? '#5566a0' : '#8a97c4'
        ],
        'fill-extrusion-height': rising('render_height'),
        'fill-extrusion-base': rising('render_min_height'),
        'fill-extrusion-opacity': 0.9
      }
    },
    layers.find((layer) => layer.type === 'symbol')?.id
  )
}

/** Mountains and a sky. Only where there are none yet: they outlast a new drawing. */
function raiseTerrain(map: MapLibre, dark: boolean): void {
  if (!map.getSource('atlas-heights'))
    map.addSource('atlas-heights', {
      type: 'raster-dem',
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 13,
      attribution: 'Terrain: Mapzen/AWS Terrain Tiles (SRTM/NASA, GMTED, ETOPO1)'
    })
  if (!map.getTerrain()) {
    // A flight that began over flat land would crash into them, and the map with it.
    map.stop()
    map.setTerrain({ source: 'atlas-heights', exaggeration: 1.3 })
  }
  map.setSky({
    'sky-color': dark ? '#0b1220' : '#87b2d9',
    'sky-horizon-blend': 0.6,
    'horizon-color': dark ? '#5b6b8c' : '#e8eef7',
    'horizon-fog-blend': 0.6,
    'fog-color': dark ? '#0b1220' : '#cdd6e6',
    'fog-ground-blend': 0.7,
    'atmosphere-blend': 0.8
  })
}

/**
 * Take off what lies over the basemap and put it on anew, with the data in it.
 *
 * Never by filling sources that were empty when the map loaded: those stay empty in
 * MapLibre. Starting over costs nothing at this size.
 */
export function drawScene(map: MapLibre, scene: Scene): void {
  const { layers, sources } = map.getStyle()
  for (const { id } of layers) if (id.startsWith('atlas-')) map.removeLayer(id)
  for (const id of Object.keys(sources)) if (id.startsWith('atlas-') && id !== 'atlas-heights') map.removeSource(id)

  if (scene.threeD) {
    raiseTerrain(map, scene.dark)
    addBuildings(map, scene.dark)
  } else if (map.getTerrain()) map.setTerrain(null)
  for (const [id, source] of Object.entries(sourcesOf(scene))) map.addSource(id, source)
  for (const layer of layersOf(scene)) map.addLayer(layer)
}

/** The next frame of a migration that is already on the map. */
export function showFrame(map: MapLibre, { moves, people, meetings }: MigrationFrame): void {
  for (const [id, data] of Object.entries({ 'atlas-moves': moves, 'atlas-people': people, 'atlas-meetings': meetings }))
    (map.getSource(id) as GeoJSONSource | undefined)?.setData(data)
}

/** Keep the journey's line moving in the direction of the journey; returns how to stop it. */
export function walkRoute(map: MapLibre): () => void {
  let step = 0
  const timer = setInterval(() => {
    step = (step + 1) % DASHES.length
    if (map.getLayer('atlas-route-dash')) map.setPaintProperty('atlas-route-dash', 'line-dasharray', DASHES[step])
  }, 90)
  return () => clearInterval(timer)
}
