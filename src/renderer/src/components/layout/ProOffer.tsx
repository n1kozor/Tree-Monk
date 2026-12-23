import { useState } from 'react'
import { BookText, BriefcaseBusiness, ExternalLink, LayoutTemplate, Lock, UploadCloud } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PRODUCT_BRAND } from '@shared/product'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { IconTile } from '@/components/ui/icon-tile'
import { isWeb } from '@/lib/demo'

/** What the paid edition adds, each with a name and a sentence in `proOffer`. */
const EXTRAS = [
  ['familysearch', UploadCloud],
  ['books', BookText],
  ['clients', BriefcaseBusiness],
  ['templates', LayoutTemplate],
  ['lock', Lock]
] as const

/** The languages its page on the website exists in; everybody else gets the English one. */
const PAGES = ['hu', 'en', 'de']

/** The way to the paid edition: a button in the top bar, and what that edition offers. */
export function ProOffer(): JSX.Element {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const language = i18n.language.slice(0, 2)
  const page = `https://treemonk.eu/${PAGES.includes(language) ? language : 'en'}/pro`

  return (
    <>
      <button
        type="button"
        data-testid="pro-offer"
        title={t('proOffer.button')}
        aria-label={t('proOffer.button')}
        onClick={() => setOpen(true)}
        className="mr-1.5 h-8 shrink-0 whitespace-nowrap rounded-lg bg-gradient-to-r from-[#f7d98a] to-[#e6b45e] px-2.5 text-[13px] font-semibold text-[#173c36] ring-1 ring-inset ring-black/10 transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
      >
        <span className="min-[1400px]:hidden">Pro</span>
        <span className="hidden min-[1400px]:inline">{t('proOffer.button')}</span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader title={`${PRODUCT_BRAND} 2027 Pro`} note={t('proOffer.intro')} />
          <ul className="space-y-3">
            {EXTRAS.map(([id, icon]) => (
              <li key={id} className="flex gap-3">
                <IconTile icon={icon} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold leading-5">{t(`proOffer.${id}.name`)}</p>
                  <p className="text-[13px] leading-5 text-muted-foreground">{t(`proOffer.${id}.about`)}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="space-y-2 rounded-2xl bg-foreground/[0.04] px-5 py-4 text-[13px] leading-5">
            <p>
              <strong className="font-semibold">{t('proOffer.stays')}</strong> {t('proOffer.staysNote')}
            </p>
            {!isWeb() && (
              <p className="text-muted-foreground">
                {t('proOffer.switching', { place: `${t('nav.settings')} → ${t('settings.sectionData')}` })}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t('common.close')}
            </Button>
            <Button onClick={() => void window.api.app.openExternal(page)}>
              {t('proOffer.look')}
              <ExternalLink />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
