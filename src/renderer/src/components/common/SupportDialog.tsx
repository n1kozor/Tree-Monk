import { useTranslation } from 'react-i18next'
import { ExternalLink, Heart } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { PAYPAL_CODE, REVOLUT_CODE } from './supportCodes'

const METHODS = [
  { name: 'Revolut', page: 'revolut.me/attilaj9nv', code: REVOLUT_CODE },
  { name: 'PayPal', page: 'paypal.me/TreeV1Monk', code: PAYPAL_CODE }
]

/** The ways to support the work: a code for the phone, a button for this machine. */
function SupportMethods(): JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3">
        {METHODS.map(({ name, page, code }) => (
          <div key={name} className="tm-card flex flex-col items-center gap-3 p-4">
            {/* Phones read dark on white only, whatever the theme. */}
            <svg
              viewBox="0 0 37 37"
              role="img"
              aria-label={`${name} QR`}
              shapeRendering="crispEdges"
              className="h-32 w-32 rounded-xl bg-white p-2"
            >
              <path d={code} />
            </svg>
            <Button
              variant="outline"
              className="w-full"
              title={page}
              onClick={() => void window.api.app.openExternal(`https://${page}`)}
            >
              {name}
              <ExternalLink />
            </Button>
          </div>
        ))}
      </div>
      <p className="text-center text-xs text-muted-foreground">{t('support.scan')}</p>
    </div>
  )
}

interface OpenProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** From the menu, whenever somebody looks for it. */
export function SupportDialog({ open, onOpenChange }: OpenProps): JSX.Element {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader icon={Heart} tone="family" title={t('support.title')} />
        <p className="text-sm leading-6">{t('support.intro')}</p>
        <SupportMethods />
      </DialogContent>
    </Dialog>
  )
}

/**
 * The same as an invitation: once after the first launch and, however it was closed,
 * never again. Nothing depends on it and nothing is expected.
 */
export function SupportInviteDialog({ open, onOpenChange }: OpenProps): JSX.Element {
  const { t } = useTranslation()
  const close = (): void => {
    void window.api.supportInvite?.markSeen?.()
    onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader icon={Heart} tone="family" title={t('supportInvite.title')} />
        <p className="text-sm leading-6">{t('supportInvite.body')}</p>
        <SupportMethods />
        <p className="text-[13px] leading-5 text-muted-foreground">{t('supportInvite.anytime')}</p>
        <DialogFooter>
          <Button onClick={close}>{t('supportInvite.ok')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
