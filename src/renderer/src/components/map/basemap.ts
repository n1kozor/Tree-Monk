import type { Map as MapLibre, StyleSpecification } from 'maplibre-gl'
import { filterByDate } from '@openhistoricalmap/maplibre-gl-dates'
import historical from '@openhistoricalmap/map-styles/dist/historical/historical.json'
import type { AtlasSettings } from '@/store/useAtlasSettings'

export interface Basemap {
  key: 'light' | 'dark' | 'city' | 'historical'
  style: string | StyleSpecification
  /** A font this style's server really has. */
  font: string
}

/**
 * The modern maps come from OpenFreeMap, which asks for no key; "liberty" is the one
 * with the buildings' heights. The period map is OpenHistoricalMap's, where every
 * border and place carries the years it existed in.
 */
const BASEMAPS: Record<Basemap['key'], Basemap> = {
  light: { key: 'light', style: 'https://tiles.openfreemap.org/styles/positron', font: 'Noto Sans Bold' },
  dark: { key: 'dark', style: 'https://tiles.openfreemap.org/styles/dark', font: 'Noto Sans Bold' },
  city: { key: 'city', style: 'https://tiles.openfreemap.org/styles/liberty', font: 'Noto Sans Bold' },
  historical: {
    key: 'historical',
    style: historical as unknown as StyleSpecification,
    font: 'OpenHistorical Bold'
  }
}

export function basemapFor({ basemap, mode }: Pick<AtlasSettings, 'basemap' | 'mode'>, darkTheme: boolean): Basemap {
  if (basemap === 'historical') return BASEMAPS.historical
  if (mode === '3d') return BASEMAPS.city
  return BASEMAPS[basemap === 'auto' ? (darkTheme ? 'dark' : 'light') : basemap]
}

/** Set the period map to a year. */
export function showYear(map: MapLibre, year: number): void {
  try {
    if (map.getStyle()?.layers?.length) filterByDate(map, String(Math.round(year)))
  } catch {
    /* the style is just being replaced; it gets its year when it is drawn */
  }
}

/**
 * Place names in the language of the app, where the map has them; else in Latin
 * letters, else as they are written there. Our own layers are left alone.
 */
export function localizeLabels(map: MapLibre, language: string): void {
  const name = ['coalesce', ['get', `name:${language.slice(0, 2)}`], ['get', 'name:latin'], ['get', 'name']]
  for (const layer of map.getStyle()?.layers ?? []) {
    if (layer.type !== 'symbol' || layer.id.startsWith('atlas-')) continue
    if (!JSON.stringify(layer.layout?.['text-field'] ?? '').includes('name')) continue
    try {
      map.setLayoutProperty(layer.id, 'text-field', name)
    } catch {
      /* the layer went away with its style */
    }
  }
}
