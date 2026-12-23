import { memo, useMemo } from 'react'
import type { NodeProps } from '@xyflow/react'
import { MapPin } from 'lucide-react'
import type { BoardNodeData } from '../useBoardStore'
import { BoardCard } from './BoardCard'

const ZOOM = 13
const TILE = 256

/** Web-Mercator tile coords for a lat/lng at a zoom level (fractional). */
function project(lat: number, lng: number, z: number): { x: number; y: number } {
  const n = 2 ** z
  const latRad = (lat * Math.PI) / 180
  return {
    x: ((lng + 180) / 360) * n * TILE,
    y: ((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * n * TILE
  }
}

/** A static raster map centred on (lat,lng), filling w×h. No interactivity —
 *  it's a torn map fragment for the corkboard. Tiles come straight from
 *  OpenStreetMap (key-free; Carto locked its basemaps behind API keys).
 *  The host must stay whitelisted in both index.html CSP img-src lists. */
function MapTiles({ lat, lng, w, h }: { lat: number; lng: number; w: number; h: number }): JSX.Element {
  const tiles = useMemo(() => {
    const n = 2 ** ZOOM
    const c = project(lat, lng, ZOOM)
    const left = c.x - w / 2
    const top = c.y - h / 2
    const out: { src: string; left: number; top: number }[] = []
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + w) / TILE); tx++) {
      for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + h) / TILE); ty++) {
        if (ty < 0 || ty >= n) continue
        const wx = ((tx % n) + n) % n
        out.push({
          src: `https://tile.openstreetmap.org/${ZOOM}/${wx}/${ty}.png`,
          left: tx * TILE - left,
          top: ty * TILE - top
        })
      }
    }
    return out
  }, [lat, lng, w, h])

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ filter: 'sepia(0.45) contrast(0.92) brightness(1.05) saturate(0.8)' }}>
      {tiles.map((t, i) => (
        <img
          key={i}
          src={t.src}
          alt=""
          draggable={false}
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute select-none"
          style={{ left: t.left, top: t.top, width: TILE, height: TILE }}
        />
      ))}
    </div>
  )
}

/** A piece of an old paper map, with a place in the middle. */
function MapNodeImpl(node: NodeProps): JSX.Element {
  const data = node.data as BoardNodeData
  const width = data.width ?? 260
  const height = data.height ?? 200
  const [lat, lng] = (data.content ?? '').split(',').map(Number)
  const known = Number.isFinite(lat) && Number.isFinite(lng)
  return (
    <BoardCard
      node={node}
      width={width}
      paper="overflow-hidden rounded-[2px] shadow-[0_10px_22px_-10px_rgba(0,0,0,0.55)] ring-1 ring-black/10"
      className="p-1.5"
      // The mount around the map, the same on both boards.
      style={{ background: '#efe3c8' }}
    >
      <div className="relative grid place-items-center overflow-hidden rounded-[2px] text-red-700" style={{ height }}>
        {known && <MapTiles lat={lat} lng={lng} w={width - 12} h={height} />}
        {/* Its tip points at the place. */}
        <MapPin className="relative h-7 w-7 -translate-y-1/2 fill-red-500/90 drop-shadow" strokeWidth={1.5} />
        <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_36px_rgba(80,60,20,0.45)]" />
        {/* Asked for by OpenStreetMap. */}
        <span className="absolute bottom-0 right-0 bg-white/55 px-1 text-[8px] leading-tight text-zinc-700">
          © OpenStreetMap
        </span>
      </div>
      {data.label && (
        <p className="mt-1 truncate px-1 text-center text-xs font-semibold text-zinc-800" title={data.label}>
          {data.label}
        </p>
      )}
    </BoardCard>
  )
}

export const MapNode = memo(MapNodeImpl)
