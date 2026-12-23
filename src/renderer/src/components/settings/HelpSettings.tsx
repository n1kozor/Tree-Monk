import { useEffect, useState } from 'react'
import { BookOpen, Info, LifeBuoy, MessageCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AppIcon } from '@/components/common/AppIcon'
import { FsSolutionBadge, FsTrademarkNotice } from '@/components/common/FsBrand'
import { Button } from '@/components/ui/button'
import { useFsAccount } from '@/hooks/useFsAccount'
import { isWeb } from '@/lib/demo'
import { writeToDeveloper } from '@/lib/feedback'
import { PRODUCT_NAME } from '@shared/product'
import { SettingRow, SettingsCard } from './SettingRow'

/**
 * The credits. FamilySearch's brand guide asks for its trademark notice here, and for
 * our own name to stay the more prominent one; a build that cannot reach FamilySearch
 * shows neither its name nor its logo.
 */
function About(): JSX.Element {
  const { t } = useTranslation()
  const { configured } = useFsAccount()
  const [version, setVersion] = useState('')
  useEffect(() => {
    void window.api.updates.version().then(setVersion, () => undefined)
  }, [])
  return (
    <SettingsCard icon={Info} title={t('about.title')}>
      <div className="flex items-center gap-3.5 px-5 py-3">
        <AppIcon className="h-11 w-11 shrink-0" />
        <div>
          <p className="text-base font-semibold leading-6">
            {PRODUCT_NAME} <span className="font-normal tabular-nums text-muted-foreground">{version}</span>
          </p>
          <p className="text-xs leading-4 text-muted-foreground">{t('about.copyright')}</p>
        </div>
      </div>
      {configured && (
        <div className="space-y-3 px-5 py-4">
          <p className="text-xs leading-4 text-muted-foreground">{t('about.fsCredit')}</p>
          <FsSolutionBadge height={44} />
          <FsTrademarkNotice />
        </div>
      )}
    </SettingsCard>
  )
}

export function HelpSettings(): JSX.Element {
  const { t, i18n } = useTranslation()
  return (
    <>
      <SettingsCard icon={LifeBuoy} title={t('settings.sectionHelp')}>
        {!isWeb() && (
          <SettingRow icon={BookOpen} title={t('help.openManual')} note={t('settings.manualDesc')}>
            <Button variant="outline" onClick={() => void window.api.app.openManual(i18n.language)}>
              {t('common.open')}
            </Button>
          </SettingRow>
        )}
        <SettingRow icon={MessageCircle} title={t('feedback.title')} note={t('feedback.desc')}>
          <Button variant="outline" onClick={() => writeToDeveloper(t)}>
            {t('feedback.send')}
          </Button>
        </SettingRow>
      </SettingsCard>
      <About />
    </>
  )
}
