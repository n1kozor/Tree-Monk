import { useRef, useState, type PointerEvent, type SyntheticEvent } from 'react'
import { Crop, ImageUp, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Person } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { percent, SliderRow } from '@/components/ui/slider'
import { mediaThumb } from '@/lib/mediaUrl'
import { choosePhoto, framePhoto, removePhoto } from '@/lib/personPhoto'
import { DEFAULT_FRAME, frameOverflow, frameStyle, parseFrame, type PhotoFrame } from '@/lib/photoFrame'
import { fullName } from '@/lib/utils'

const within = (n: number): number => Math.min(1, Math.max(0, n))

/** Moves and enlarges somebody's picture until the face is in the middle. It is drawn
 *  as every avatar draws it, so this is what will be seen everywhere. */
export function PhotoFrameDialog({ person, onClose }: { person: Person; onClose: () => void }): JSX.Element {
  const { t } = useTranslation()
  const [frame, setFrame] = useState(() => parseFrame(person.profilePhotoCrop))
  const [busy, setBusy] = useState(false)
  const held = useRef<{ x: number; y: number } | null>(null)

  const drag = (e: PointerEvent<HTMLDivElement>): void => {
    if (!held.current) return
    const { clientWidth, clientHeight } = e.currentTarget
    const dx = e.clientX - held.current.x
    const dy = e.clientY - held.current.y
    held.current = { x: e.clientX, y: e.clientY }
    // The picture goes with the pointer, as far as there is something of it to show.
    setFrame((f) => {
      const over = frameOverflow(f)
      return {
        ...f,
        x: over.x > 0 ? within(f.x - dx / (over.x * clientWidth)) : f.x,
        y: over.y > 0 ? within(f.y - dy / (over.y * clientHeight)) : f.y
      }
    })
  }
  const measure = ({ currentTarget: image }: SyntheticEvent<HTMLImageElement>): void => {
    if (image.naturalWidth && image.naturalHeight)
      setFrame((f) => ({ ...f, a: image.naturalWidth / image.naturalHeight }))
  }
  const finish = async (work: Promise<void>): Promise<void> => {
    setBusy(true)
    try {
      await work
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader icon={Crop} title={t('photo.adjust')} note={fullName(person)} />
        <div className="flex flex-col items-center gap-4">
          <div
            onPointerDown={(e) => {
              held.current = { x: e.clientX, y: e.clientY }
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={drag}
            onPointerUp={() => (held.current = null)}
            onPointerCancel={() => (held.current = null)}
            className="relative h-60 w-60 cursor-grab touch-none select-none overflow-hidden rounded-full bg-muted ring-1 ring-border active:cursor-grabbing"
          >
            {person.profilePhotoId && (
              <img
                src={mediaThumb(person.profilePhotoId, 512)}
                alt={fullName(person)}
                style={frameStyle(frame)}
                draggable={false}
                onLoad={measure}
                className="pointer-events-none"
              />
            )}
          </div>
          <p className="text-xs text-muted-foreground">{t('photo.dragHint')}</p>
          <SliderRow
            className="w-full"
            label={t('photo.zoom')}
            min={1}
            max={4}
            step={0.02}
            value={frame.scale}
            format={percent}
            onChange={(scale) => setFrame((f) => ({ ...f, scale }))}
          />
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                onClose()
                void choosePhoto(person.id)
              }}
            >
              <ImageUp />
              {t('photo.replace')}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setFrame((f): PhotoFrame => ({ ...DEFAULT_FRAME, a: f.a }))}>
              {t('photo.reset')}
            </Button>
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            className="mr-auto text-destructive hover:text-destructive"
            onClick={() => void finish(removePhoto(person, parseFrame(person.profilePhotoCrop)))}
          >
            <Trash2 />
            {t('photo.remove')}
          </Button>
          <Button variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button busy={busy} onClick={() => void finish(framePhoto(person, frame))}>
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
