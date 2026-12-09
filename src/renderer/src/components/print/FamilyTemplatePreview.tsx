import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const MIN_ZOOM = 100
const MAX_ZOOM = 800
const PADDING = 20
type Camera = { zoom: number; x: number; y: number }
type Size = { width: number; height: number }
const INITIAL: Camera = { zoom: MIN_ZOOM, x: 0, y: 0 }
// Camera updates must never replace/reparse the embedded artwork and fonts.
const Artwork = memo(function Artwork({ svg }: { svg: string }): JSX.Element {
  return <div className="h-full w-full" dangerouslySetInnerHTML={{ __html: svg }} />
})

function fittedSize(viewport: Size, ratio: number): Size {
  const width = Math.max(1, Math.min(viewport.width - PADDING * 2, (viewport.height - PADDING * 2) * ratio))
  return { width, height: width / ratio }
}

/** Keep a small part of the sheet reachable, even after a very long drag. */
function constrain(camera: Camera, viewport: Size, ratio: number): Camera {
  const sheet = fittedSize(viewport, ratio)
  const visible = Math.min(64, viewport.width / 4, viewport.height / 4)
  const maxX = Math.max(0, (viewport.width + sheet.width * camera.zoom / 100) / 2 - visible)
  const maxY = Math.max(0, (viewport.height + sheet.height * camera.zoom / 100) / 2 - visible)
  return { ...camera, x: Math.max(-maxX, Math.min(maxX, camera.x)), y: Math.max(-maxY, Math.min(maxY, camera.y)) }
}

export function FamilyTemplatePreview({
  svg, paper, generations, pageWidth, pageHeight, resetKey, ready, error, onRetry
}: {
  svg: string
  paper: string
  generations: number
  pageWidth: number
  pageHeight: number
  resetKey: string
  ready: boolean
  error: boolean
  onRetry: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const hintId = useId()
  const viewportRef = useRef<HTMLDivElement>(null)
  const sizeRef = useRef<Size>({ width: 800, height: 600 })
  const [size, setSize] = useState(sizeRef.current)
  const [camera, setCamera] = useState<Camera>(INITIAL)
  const cameraRef = useRef(camera)
  const frameRef = useRef<number | null>(null)
  const settleRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [moving, setMoving] = useState(false)
  const ratio = pageWidth / pageHeight
  const ratioRef = useRef(ratio)
  ratioRef.current = ratio
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ id: number; clientX: number; clientY: number } | null>(null)
  const enabled = ready && !error

  const move = useCallback((next: Camera): void => {
    const bounded = constrain(next, sizeRef.current, ratioRef.current)
    cameraRef.current = bounded
    // Coalesce high-rate trackpad/pointer input into one camera commit per frame.
    if (frameRef.current === null) frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null
      setCamera(cameraRef.current)
    })
    setMoving(true)
    if (settleRef.current !== null) clearTimeout(settleRef.current)
    settleRef.current = setTimeout(() => { settleRef.current = null; setMoving(false) }, 140)
  }, [])
  useEffect(() => () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
    if (settleRef.current !== null) clearTimeout(settleRef.current)
  }, [])
  const stopDrag = useCallback((): void => {
    const pointer = drag.current
    drag.current = null
    setDragging(false)
    if (pointer && viewportRef.current?.hasPointerCapture(pointer.id)) {
      viewportRef.current.releasePointerCapture(pointer.id)
    }
  }, [])
  const fit = useCallback((): void => {
    stopDrag()
    move(INITIAL)
  }, [move, stopDrag])

  useLayoutEffect(() => { fit() }, [resetKey, fit])
  useEffect(() => { if (!enabled) stopDrag() }, [enabled, stopDrag])
  useEffect(() => {
    const element = viewportRef.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      // The application retains this view while other menus are active.
      if (width <= 0 || height <= 0) return
      const next = { width, height }
      const factor = fittedSize(next, ratioRef.current).width / fittedSize(sizeRef.current, ratioRef.current).width
      sizeRef.current = next
      setSize(next)
      stopDrag()
      const current = cameraRef.current
      move({ ...current, x: current.x * factor, y: current.y * factor })
    })
    observer.observe(element)
    window.addEventListener('blur', stopDrag)
    return () => {
      observer.disconnect()
      window.removeEventListener('blur', stopDrag)
    }
  }, [move, stopDrag])

  const zoomAt = useCallback((zoom: number, x = sizeRef.current.width / 2, y = sizeRef.current.height / 2): void => {
    const current = cameraRef.current
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom))
    if (nextZoom === current.zoom) return
    const factor = nextZoom / current.zoom
    // Offsets are relative to the viewport centre. Preserve the document point
    // beneath the cursor (or the viewport centre for the toolbar/keyboard).
    move({
      zoom: nextZoom,
      x: (x - sizeRef.current.width / 2) * (1 - factor) + current.x * factor,
      y: (y - sizeRef.current.height / 2) * (1 - factor) + current.y * factor
    })
  }, [move])

  useEffect(() => {
    const element = viewportRef.current
    if (!element) return
    const wheel = (event: WheelEvent): void => {
      // React's delegated wheel listener is passive. This native listener also
      // stops Ctrl+wheel/trackpad pinch from changing the whole application's zoom.
      event.preventDefault()
      event.stopPropagation()
      if (!enabled) return
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? sizeRef.current.height : 1)
      const bounds = element.getBoundingClientRect()
      zoomAt(cameraRef.current.zoom * Math.exp(-delta * 0.002), event.clientX - bounds.left, event.clientY - bounds.top)
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [enabled, zoomAt])

  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (!enabled || !event.isPrimary || (event.button !== 0 && event.button !== 1)) return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, clientX: event.clientX, clientY: event.clientY }
    setDragging(true)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const pointer = drag.current
    if (!pointer || pointer.id !== event.pointerId) return
    if (event.buttons === 0) { stopDrag(); return }
    move({ ...cameraRef.current, x: cameraRef.current.x + event.clientX - pointer.clientX, y: cameraRef.current.y + event.clientY - pointer.clientY })
    pointer.clientX = event.clientX
    pointer.clientY = event.clientY
  }
  const onPointerEnd = (event: PointerEvent<HTMLDivElement>): void => {
    if (drag.current?.id === event.pointerId) stopDrag()
  }
  const sheet = fittedSize(size, ratio)
  const scale = camera.zoom / 100

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-muted/30">
      <div className="space-y-1 border-b border-border px-4 py-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{t('templates.preview')} · {paper} · {t('templates.generations', { count: generations })}</span>
          <div className="flex items-center gap-1">
            <Button data-testid="template-zoom-out" variant="ghost" size="icon" className="h-7 w-7" aria-label={t('templates.zoomOut')} disabled={!enabled || camera.zoom <= MIN_ZOOM} onClick={() => zoomAt(cameraRef.current.zoom - 25)}><ZoomOut className="h-4 w-4" /></Button>
            <button data-testid="template-zoom-fit" className="min-w-12 rounded px-1 py-1 text-center tabular-nums hover:bg-accent" title={t('templates.fit')} aria-label={t('templates.fit')} onClick={fit}>{Math.round(camera.zoom)}%</button>
            <Button data-testid="template-zoom-in" variant="ghost" size="icon" className="h-7 w-7" aria-label={t('templates.zoomIn')} disabled={!enabled || camera.zoom >= MAX_ZOOM} onClick={() => zoomAt(cameraRef.current.zoom + 25)}><ZoomIn className="h-4 w-4" /></Button>
          </div>
        </div>
        <p id={hintId}>{t('templates.navigationHint')}</p>
      </div>
      <div
        ref={viewportRef}
        data-testid="template-viewport"
        role="region"
        aria-label={t('templates.preview')}
        aria-describedby={hintId}
        tabIndex={0}
        style={{ contain: 'layout paint' }}
        className={cn('relative min-h-0 flex-1 overflow-hidden overscroll-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary', enabled && 'select-none touch-none', enabled && (dragging ? 'cursor-grabbing' : 'cursor-grab'))}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
        onDoubleClick={() => { if (enabled) fit() }}
        onDragStart={event => event.preventDefault()}
        onKeyDown={event => {
          if (!enabled || event.target !== event.currentTarget) return
          if (event.key === '+' || event.key === '=') zoomAt(cameraRef.current.zoom + 25)
          else if (event.key === '-' || event.key === '_') zoomAt(cameraRef.current.zoom - 25)
          else if (event.key === '0' || event.key === 'Home') fit()
          else if (event.key === 'Escape') stopDrag()
          else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
            const distance = event.shiftKey ? 120 : 40
            move({ ...cameraRef.current,
              x: cameraRef.current.x + (event.key === 'ArrowLeft' ? distance : event.key === 'ArrowRight' ? -distance : 0),
              y: cameraRef.current.y + (event.key === 'ArrowUp' ? distance : event.key === 'ArrowDown' ? -distance : 0)
            })
          } else return
          event.preventDefault()
          event.stopPropagation()
        }}
      >
        {error ? <div role="alert" className="space-y-3 p-6 text-center"><p>{t('templates.imageError')}</p><Button variant="outline" onClick={onRetry}>{t('templates.retry')}</Button></div> : (
          <div
            data-testid="template-preview"
            data-ready={ready}
            className="absolute bg-white shadow-lg"
            style={{ width: sheet.width, height: sheet.height,
              left: '50%', top: '50%',
              transform: `translate3d(${camera.x - sheet.width * scale / 2}px, ${camera.y - sheet.height * scale / 2}px, 0) scale(${scale})`, transformOrigin: 'top left',
              willChange: moving ? 'transform' : undefined
            }}
          ><Artwork svg={svg} /></div>
        )}
      </div>
    </main>
  )
}
