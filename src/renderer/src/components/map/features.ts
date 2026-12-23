import { EVENTS } from '@/lib/eventLook'
import { arcLine, BRANCH_COLOR, type BranchKey, type MigrationData, type MigMove } from '@/lib/migration'
import type { AtlasPoint } from '@shared/types'

/* What the map draws, as GeoJSON. */

export type Features = GeoJSON.FeatureCollection

const collect = (features: GeoJSON.Feature[]): Features => ({ type: 'FeatureCollection', features })
export const NO_FEATURES = collect([])

const point = (lon: number, lat: number, properties: GeoJSON.GeoJsonProperties): GeoJSON.Feature => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lon, lat] },
  properties
})
const line = (coordinates: [number, number][], properties: GeoJSON.GeoJsonProperties = {}): GeoJSON.Feature => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates },
  properties
})

const sameSpot = (a: AtlasPoint, b: AtlasPoint): boolean => a.lat === b.lat && a.lon === b.lon

export const eventFeatures = (points: readonly AtlasPoint[]): Features =>
  collect(
    points.map((p) =>
      point(p.lon, p.lat, {
        color: EVENTS[p.kind].color,
        personId: p.personId,
        personName: p.personName,
        year: p.year ?? '',
        place: p.place
      })
    )
  )

/** Everybody's way from place to place, for lives with more than one of them. */
export function pathFeatures(lives: Iterable<readonly AtlasPoint[]>): Features {
  const paths: GeoJSON.Feature[] = []
  for (const life of lives) {
    const stops = life.filter((p, i) => i === 0 || !sameSpot(p, life[i - 1]))
    if (stops.length > 1) paths.push(line(stops.map((p) => [p.lon, p.lat])))
  }
  return collect(paths)
}

/** One person's life: the places in the order they came to them, and the way between. */
export function journeyFeatures(life: readonly AtlasPoint[]): { route: Features; stops: Features } {
  const places = life.filter((p, i) => life.findIndex((other) => sameSpot(p, other)) === i)
  return {
    route: pathFeatures([life]),
    stops: collect(places.map((p, i) => point(p.lon, p.lat, { n: i + 1, color: EVENTS[p.kind].color })))
  }
}

/** One moment of the migration: the moves so far, where everybody is, and where
 *  the two sides have met. */
export interface MigrationFrame {
  moves: Features
  people: Features
  meetings: Features
}

/** Dots stay a while after the last date of a life, so that short ones do not just blink. */
const LINGER = 8

/** The arcs are bent once; after that a frame is a matter of picking by year. */
export function migrationFrames({ moves, stays, meetings }: MigrationData): (year: number) => MigrationFrame {
  const arcs = moves.map((move: MigMove) => ({
    move,
    arc: arcLine(move.fromLon, move.fromLat, move.toLon, move.toLat)
  }))
  return (year) => {
    const latest = new Map<string, { lat: number; lon: number; branch: BranchKey; to: number }>()
    for (const stay of stays) {
      if (stay.from > year) continue
      const before = latest.get(stay.personId)
      if (!before || stay.from >= before.to || stay.to >= year) latest.set(stay.personId, stay)
    }
    return {
      moves: collect(
        arcs
          .filter(({ move }) => move.year <= year)
          .map(({ move, arc }) =>
            line(arc, { color: BRANCH_COLOR[move.branch], age: Math.min(year - move.year, 60) })
          )
      ),
      people: collect(
        [...latest.values()]
          .filter((stay) => year <= stay.to + LINGER)
          .map((stay) => point(stay.lon, stay.lat, { color: BRANCH_COLOR[stay.branch] }))
      ),
      meetings: collect(
        meetings.flatMap((meeting, index) =>
          meeting.from <= year ? [point(meeting.lon, meeting.lat, { index, count: meeting.people.length })] : []
        )
      )
    }
  }
}
