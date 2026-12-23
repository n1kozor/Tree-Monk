import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { useTranslation } from 'react-i18next'
import { X, type LucideIcon } from 'lucide-react'
import { IconTile, type Tone } from '@/components/ui/icon-tile'
import { cn } from '@/lib/utils'

/** What the `animate-out` below takes. A `duration-…` beside it would not change that, but have every
 *  change of style glide, the one to paper included. */
const FADE_MS = 150

/** The <FadeOut> around a dialog has nothing in it any more. */
const Leaving = React.createContext(false)

/**
 * For a dialog that exists only while it is open: `<FadeOut>{editing && <EditDialog … />}</FadeOut>`.
 * By itself React takes it away at once. In here it stays, just as it was, until it has faded out,
 * and what is opened next starts anew.
 */
function FadeOut({ children }: { children?: React.ReactElement | false | null | '' }): JSX.Element {
  const open = !!children
  const leaving = React.useContext(Leaving)
  const last = React.useRef(children)
  const [state, setState] = React.useState({ open, round: 0, gone: !open })
  if (open !== state.open) setState({ open, round: state.round + (open ? 1 : 0), gone: false })

  React.useEffect(() => {
    if (open) last.current = children
  })
  React.useEffect(() => {
    if (open || state.gone) return
    const timer = setTimeout(() => setState((now) => ({ ...now, gone: true })), FADE_MS)
    return () => clearTimeout(timer)
  }, [open, state.gone])

  return (
    <Leaving.Provider value={leaving || !open}>
      <React.Fragment key={state.round}>{open ? children : !state.gone && last.current}</React.Fragment>
    </Leaving.Provider>
  )
}

function Dialog({ open, ...props }: DialogPrimitive.DialogProps): JSX.Element {
  const leaving = React.useContext(Leaving)
  return <DialogPrimitive.Root open={open && !leaving} {...props} />
}
const DialogPortal = DialogPrimitive.Portal

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-50 bg-black/40 backdrop-blur-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
      className
    )}
    {...props}
  />
))
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName

/** A dialog that begins with a field is ready for typing. Any other takes the focus itself:
 *  a ring around whichever button happens to be the first would look like a choice. */
function takeFocus(e: Event): void {
  const dialog = e.currentTarget as HTMLElement
  const first = dialog.querySelector(':is(input, textarea, button, a[href], [tabindex="0"]):not(:disabled)')
  if (first?.matches('input, textarea')) return
  e.preventDefault()
  dialog.focus()
}

/** What is fading out can only be looked at: a second click on "Save" would save it twice. */
function onlyWhileOpen(e: React.SyntheticEvent<HTMLElement>): void {
  if (e.currentTarget.dataset.state !== 'closed') return
  e.preventDefault()
  e.stopPropagation()
}

/** Never taller than the window: what does not fit is scrolled. Margins hold it in the middle,
 *  because the animations have a `transform` of their own. */
const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { hideClose?: boolean }
>(({ className, children, hideClose = false, ...props }, ref) => {
  const { t } = useTranslation()
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        onOpenAutoFocus={takeFocus}
        onClickCapture={onlyWhileOpen}
        onKeyDownCapture={onlyWhileOpen}
        className={cn(
          // [&>*]:min-w-0 — grid items default to min-width:auto, so one long
          // unbreakable line (e.g. a full FamilySearch place name) would widen
          // the column past the dialog and push every sibling out with it.
          'glass-strong fixed inset-0 z-50 m-auto grid h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg scroll-pb-20 gap-4 overflow-y-auto rounded-3xl p-6 text-card-foreground outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 [&>*]:min-w-0',
          className
        )}
        {...props}
      >
        {children}
        {!hideClose && (
          <DialogPrimitive.Close
            title={t('common.close')}
            className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.07] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" />
            <span className="sr-only">{t('common.close')}</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
})
DialogContent.displayName = DialogPrimitive.Content.displayName

/** What a dialog is about, set out like the header of a page. */
function DialogHeader({
  icon,
  tone,
  title,
  note,
  className,
  children
}: {
  icon?: LucideIcon
  tone?: Tone
  title: React.ReactNode
  note?: React.ReactNode
  className?: string
  children?: React.ReactNode
}): JSX.Element {
  return (
    <div className={cn('flex gap-3 pr-8', note || children ? 'items-start' : 'items-center', className)}>
      {icon && <IconTile icon={icon} tone={tone} />}
      <div className="min-w-0 flex-1 space-y-0.5">
        <DialogPrimitive.Title className="text-lg font-semibold leading-6 tracking-tight">{title}</DialogPrimitive.Title>
        {note && (
          <DialogPrimitive.Description className="text-[13px] leading-5 text-muted-foreground">
            {note}
          </DialogPrimitive.Description>
        )}
        {children}
      </div>
    </div>
  )
}

/** The buttons at the end of a dialog. They stay in sight while a tall one is scrolled. */
function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>): JSX.Element {
  const ref = React.useRef<HTMLDivElement>(null)
  const [held, setHeld] = React.useState(false)
  React.useEffect(() => {
    const foot = ref.current
    if (!foot) return
    // Two pixels of it are out of view as long as something lies below: that is the sign.
    const watch = new IntersectionObserver(([seen]) => setHeld(seen.intersectionRatio < 0.985), {
      root: foot.closest('[role=dialog]'),
      threshold: 0.985
    })
    watch.observe(foot)
    return () => watch.disconnect()
  }, [])
  return (
    <div
      ref={ref}
      className={cn(
        'sticky bottom-[calc(-1.5rem-2px)] z-10 -mx-6 -mb-6 -mt-4 flex flex-wrap justify-end gap-2 rounded-b-3xl px-6 pb-6 pt-4',
        held && 'border-t bg-[hsl(var(--glass-solid))] pt-[15px]',
        className
      )}
      {...props}
    />
  )
}

export { Dialog, DialogContent, DialogFooter, DialogHeader, DialogOverlay, FadeOut, takeFocus }
