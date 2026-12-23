import {
  createContext,
  startTransition,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from 'react'

interface T {
  x: number
  y: number
  scale: number
}

/** Render detail level derived from the current zoom:
 *  - `full`: everything;
 *  - `lite`: no portrait images (dozens of decoded photos are the main cost of a
 *    zoomed-out tree);
 *  - `mini`: so far out that text is a few pixels tall — cards draw as plain
 *    shapes (no text, icons or buttons), which keeps a whole expanded tree cheap. */
export type TreeLod = 'full' | 'lite' | 'mini'
const TreeLodContext = createContext<TreeLod>('full')
/** Read the current level-of-detail from inside the pan/zoom canvas. */
export const useTreeLod = (): TreeLod => useContext(TreeLodContext)

/** The part of the content worth rendering right now — the visible area plus a
 *  margin, in content coordinates. `null` until the canvas has a size. */
export interface TreeWindow {
  x0: number
  y0: number
  x1: number
  y1: number
}
const TreeWindowContext = createContext<TreeWindow | null>(null)
/** Read the render window from inside the pan/zoom canvas (for virtualisation). */
export const useTreeWindow = (): TreeWindow | null => useContext(TreeWindowContext)

/** True when an axis-aligned box intersects the render window. */
export function inWindow(w: TreeWindow, x0: number, y0: number, x1: number, y1: number): boolean {
  return x1 >= w.x0 && x0 <= w.x1 && y1 >= w.y0 && y0 <= w.y1
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

// LOD thresholds, with hysteresis so the level doesn't flicker at a boundary.
const LEVELS: TreeLod[] = ['mini', 'lite', 'full']
const DROP_BELOW = [0.3, 0.5] // mini ← lite, lite ← full
const RISE_ABOVE = [0.36, 0.6] // mini → lite, lite → full
function nextLod(prev: TreeLod, scale: number): TreeLod {
  let l = LEVELS.indexOf(prev)
  while (l > 0 && scale < DROP_BELOW[l - 1]) l--
  while (l < 2 && scale > RISE_ABOVE[l]) l++
  return LEVELS[l]
}

/** Extra content rendered around the viewport, as a share of its size per side:
 *  panning that far needs no re-render. */
const MARGIN = 0.45

/**
 * Wheel-zoom (centred on the cursor) + drag-pan container.
 * When `fitKey` changes (and content dimensions are given) the camera smoothly
 * re-fits the whole content into view — used so the pedigree re-frames itself
 * on expand / collapse / new root.
 *
 * Performance: the camera transform is written straight to the DOM — panning and
 * zooming never re-render React. Only two coarse values go through React (in a
 * transition, so input always wins): the level of detail and the render window,
 * which changes only when the view leaves the margin rendered around it.
 */
export function PanZoom({
  children,
  fitKey,
  contentWidth,
  contentHeight,
  minScale,
  inset = { top: 30, bottom: 30 },
  focusKey,
  focusX,
  focusY,
  focusScale
}: {
  children: ReactNode
  fitKey?: string | number
  contentWidth?: number
  contentHeight?: number
  minScale?: number
  /** Room to leave above and below when the whole content is brought into view. */
  inset?: { top: number; bottom: number }
  focusScale?: number
  /** Pan (keeping the current zoom) so this content point centres — used to
   *  follow the just-expanded branch. */
  focusKey?: string | number
  focusX?: number
  focusY?: number
}): JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const tRef = useRef<T>({ x: 0, y: 0, scale: 1 })
  // 'live' while dragging or wheeling: raw sub-pixel offsets, no easing, and a
  // compositor layer. 'rest' otherwise: whole-pixel offsets (crisp glyphs) and
  // eased camera moves (fit / focus / recentre).
  const live = useRef(false)
  const drag = useRef<{ x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null)
  // High-Hz mice fire pointermove far faster than the display refreshes — apply
  // at most one pan update per frame.
  const pendingPan = useRef<{ x: number; y: number } | null>(null)
  const moveRaf = useRef<number | undefined>(undefined)
  const liveTimer = useRef<ReturnType<typeof setTimeout>>()
  const tightenTimer = useRef<ReturnType<typeof setTimeout>>()
  // The fitKey we last successfully framed. Lets a plain resize keep the user's
  // pan/zoom, while a never-fitted content (mounted at 0×0) still gets framed
  // as soon as a real size arrives.
  const fittedRef = useRef<string | number | undefined>(undefined)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const sizeRef = useRef({ w: 0, h: 0 })
  // Baseline the resize-compensation measures deltas against. Synced after every
  // fit so a fresh frame is never undone by a stale size delta.
  const prevSize = useRef({ w: 0, h: 0 })
  const [lod, setLod] = useState<TreeLod>('full')
  const lodRef = useRef<TreeLod>('full')
  const [win, setWin] = useState<TreeWindow | null>(null)
  const winRef = useRef<TreeWindow | null>(null)

  /** Write the camera to the layer. `ease` animates the move (at rest only). */
  const paint = (ease: boolean): void => {
    const el = layerRef.current
    if (!el) return
    const { x, y, scale } = tRef.current
    const isLive = live.current
    // At rest the offset snaps to whole pixels — a fractional translate leaves
    // every glyph on a subpixel boundary (slightly blurry text).
    el.style.transform = isLive
      ? `translate(${x}px, ${y}px) scale(${scale})`
      : `translate(${Math.round(x)}px, ${Math.round(y)}px) scale(${scale})`
    // Promote to a compositor layer ONLY while panning/zooming: the cached
    // texture keeps the interaction smooth, and dropping the hint at rest forces
    // a re-raster so the content is never left blurry at the new scale.
    el.style.willChange = isLive ? 'transform' : 'auto'
    el.style.transition = ease && !isLive ? 'transform 0.25s ease-out' : 'none'
  }

  /** The content rect a camera shows. */
  const visibleRect = (t: T): TreeWindow => {
    const { w, h } = sizeRef.current
    return { x0: -t.x / t.scale, y0: -t.y / t.scale, x1: (w - t.x) / t.scale, y1: (h - t.y) / t.scale }
  }

  /** Re-derive the level of detail and the render window from the camera. Both
   *  are coarse, so most calls change nothing and cost nothing. `from` = the
   *  camera an eased move starts at: its view stays rendered until the move ends,
   *  so nothing vanishes from under the animation. */
  const sync = (from?: T): void => {
    const t = tRef.current
    const nl = nextLod(lodRef.current, t.scale)
    if (nl !== lodRef.current) {
      lodRef.current = nl
      startTransition(() => setLod(nl))
    }
    const { w, h } = sizeRef.current
    if (!w || !h) return
    const vis = visibleRect(t)
    const vw = vis.x1 - vis.x0
    const vh = vis.y1 - vis.y0
    const cur = winRef.current
    if (cur && !from) {
      const inside = vis.x0 >= cur.x0 && vis.y0 >= cur.y0 && vis.x1 <= cur.x1 && vis.y1 <= cur.y1
      // After zooming IN the old window is far bigger than needed — shrink it.
      const oversized = (cur.x1 - cur.x0) * (cur.y1 - cur.y0) > vw * vh * 12
      if (inside && !oversized) return
    }
    let next = {
      x0: vis.x0 - vw * MARGIN,
      y0: vis.y0 - vh * MARGIN,
      x1: vis.x1 + vw * MARGIN,
      y1: vis.y1 + vh * MARGIN
    }
    if (from) {
      // Cover the start view too — unless the jump is so long that the union
      // would mount a huge stretch for a quarter-second (then it just flies).
      const a = visibleRect(from)
      const u = {
        x0: Math.min(next.x0, a.x0),
        y0: Math.min(next.y0, a.y0),
        x1: Math.max(next.x1, a.x1),
        y1: Math.max(next.y1, a.y1)
      }
      const biggest = Math.max(vw * vh, (a.x1 - a.x0) * (a.y1 - a.y0))
      if ((u.x1 - u.x0) * (u.y1 - u.y0) <= biggest * 8) next = u
      // Tighten to the destination once the move has played out.
      clearTimeout(tightenTimer.current)
      tightenTimer.current = setTimeout(() => {
        winRef.current = null
        sync()
      }, 320)
    }
    winRef.current = next
    startTransition(() => setWin(next))
  }

  /** Set the camera and apply it. */
  const move = (next: T, ease: boolean): void => {
    const from = tRef.current
    tRef.current = next
    paint(ease)
    sync(ease ? from : undefined)
  }

  /** Enter the live (interacting) state; it ends shortly after the last wheel tick. */
  const goLive = (): void => {
    if (!live.current) {
      live.current = true
      paint(false)
    }
  }
  const restSoon = (): void => {
    clearTimeout(liveTimer.current)
    liveTimer.current = setTimeout(() => {
      if (drag.current?.moved) return // still dragging — pointerup ends it
      live.current = false
      paint(false)
    }, 160)
  }

  // Initial transform (React never manages it after this).
  useLayoutEffect(() => {
    paint(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Switching views can mount this container at 0×0; the fit effect then bails
  // and the tree sits un-framed ("scattered") until the next change. A
  // ResizeObserver re-runs the fit the moment the container gets a real size.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      if (!r) return
      const next = { w: Math.round(r.width), h: Math.round(r.height) }
      sizeRef.current = next
      setSize(next)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Fit the whole content (new tree / bulk expand-collapse). Also re-runs when the
  // container size changes — but only frames content it hasn't framed yet, so a
  // plain resize keeps the current pan/zoom.
  useEffect(() => {
    if (fitKey === undefined || !contentWidth || !contentHeight) return
    if (fittedRef.current === fitKey) return
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (!rect.width || !rect.height) return // not laid out yet — ResizeObserver will re-run this
    const free = rect.height - inset.top - inset.bottom
    const scale = clamp(
      Math.min((rect.width - 60) / contentWidth, free / contentHeight),
      minScale ?? 0.25,
      1.1
    )
    move(
      {
        x: (rect.width - contentWidth * scale) / 2,
        y: inset.top + (free - contentHeight * scale) / 2,
        scale
      },
      true
    )
    fittedRef.current = fitKey
    // The frame is authoritative — re-baseline the resize delta so the camera
    // can't be nudged off this fresh fit.
    prevSize.current = { w: rect.width, h: rect.height }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, contentWidth, contentHeight, size, minScale])

  // When the container itself resizes (the tab strip appearing/disappearing, the
  // sidebar collapsing, a window resize) the already-fitted camera would go stale
  // and the tree/links look "scattered". Shift the camera by half the size delta
  // so the content point at the viewport centre stays put — no jump, zoom kept.
  useEffect(() => {
    const { w, h } = size
    const { w: pw, h: ph } = prevSize.current
    if (w && h) prevSize.current = { w, h }
    if (!pw || !ph || !w || !h) {
      sync() // first real size → the render window can be derived now
      return
    }
    const t = tRef.current
    move({ ...t, x: t.x + (w - pw) / 2, y: t.y + (h - ph) / 2 }, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size])

  // Follow a single expand/collapse — pan to the toggled node at current zoom.
  useEffect(() => {
    if (focusKey === undefined || focusX === undefined || focusY === undefined) return
    const el = containerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const t = tRef.current
    const scale = focusScale ?? t.scale
    move({ scale, x: rect.width / 2 - focusX * scale, y: rect.height / 2 - focusY * scale }, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey])

  // Drop the timers / pending pan frame on unmount.
  useEffect(
    () => () => {
      clearTimeout(liveTimer.current)
      clearTimeout(tightenTimer.current)
      if (moveRaf.current !== undefined) cancelAnimationFrame(moveRaf.current)
    },
    []
  )

  return (
    <div
      ref={containerRef}
      className="h-full w-full cursor-grab overflow-hidden active:cursor-grabbing"
      onWheel={(e) => {
        // Wheel = zoom, centred on the cursor. (Pan by dragging, or Shift+wheel.)
        goLive()
        restSoon()
        const t = tRef.current
        if (e.shiftKey && e.deltaX === 0) {
          // Shift+wheel → horizontal pan (handy for wide pedigrees).
          move({ ...t, x: t.x - e.deltaY }, false)
          return
        }
        const rect = e.currentTarget.getBoundingClientRect()
        const px = e.clientX - rect.left
        const py = e.clientY - rect.top
        const factor = Math.exp(-e.deltaY * 0.0012)
        const scale = clamp(t.scale * factor, minScale ?? 0.1, 4)
        const k = scale / t.scale
        // Keep the point under the cursor fixed while scaling.
        move({ scale, x: px - (px - t.x) * k, y: py - (py - t.y) * k }, false)
      }}
      onPointerDown={(e) => {
        ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
        drag.current = { x: e.clientX, y: e.clientY, ox: tRef.current.x, oy: tRef.current.y, moved: false }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        if (!d.moved) {
          // A click is not a drag: the layer is promoted only once it moves.
          d.moved = true
          clearTimeout(liveTimer.current)
          goLive()
        }
        // Coalesce to one camera update per animation frame.
        pendingPan.current = { x: d.ox + (e.clientX - d.x), y: d.oy + (e.clientY - d.y) }
        if (moveRaf.current === undefined) {
          moveRaf.current = requestAnimationFrame(() => {
            moveRaf.current = undefined
            const p = pendingPan.current
            pendingPan.current = null
            if (p) move({ ...tRef.current, x: p.x, y: p.y }, false)
          })
        }
      }}
      onPointerUp={() => {
        const moved = drag.current?.moved
        drag.current = null
        if (moved) {
          live.current = false
          paint(false)
        }
      }}
      onDoubleClick={(e) => {
        // Jump to the cursor: pan so the point under it lands in the viewport
        // centre (the current zoom is kept). Empty canvas → recentres there.
        const rect = e.currentTarget.getBoundingClientRect()
        const px = e.clientX - rect.left
        const py = e.clientY - rect.top
        const t = tRef.current
        move({ ...t, x: t.x + (rect.width / 2 - px), y: t.y + (rect.height / 2 - py) }, true)
      }}
    >
      <div ref={layerRef} className="h-full w-full" style={{ transformOrigin: '0 0' }}>
        <TreeLodContext.Provider value={lod}>
          <TreeWindowContext.Provider value={win}>{children}</TreeWindowContext.Provider>
        </TreeLodContext.Provider>
      </div>
    </div>
  )
}
