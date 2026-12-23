import { ALargeSmall, BadgeCheck, CalendarDays, Gauge, Palette, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Segmented } from '@/components/ui/segmented'
import { useSettings } from '@/store/useSettings'
import { SettingRow, SettingsCard, SettingSwitch } from './SettingRow'

export function AppearanceSettings(): JSX.Element {
  const { t } = useTranslation()
  const settings = useSettings()
  return (
    <SettingsCard icon={Palette} title={t('settings.sectionAppearance')}>
      <SettingRow icon={ALargeSmall} title={t('settings.fontSize')} note={t('settings.fontSizeDesc')}>
        <Segmented
          aria-label={t('settings.fontSize')}
          value={settings.fontSize}
          onChange={settings.setFontSize}
          options={[
            { value: 'small', label: t('settings.small') },
            { value: 'medium', label: t('settings.medium') },
            { value: 'large', label: t('settings.large') }
          ]}
        />
      </SettingRow>
      <SettingRow icon={CalendarDays} title={t('settings.dateFormat')} note={t('settings.dateFormatDesc')}>
        <Segmented
          aria-label={t('settings.dateFormat')}
          value={settings.dateFormat}
          onChange={settings.setDateFormat}
          options={[
            { value: 'iso', label: '1987-05-24' },
            { value: 'eu', label: '24.05.1987' },
            { value: 'us', label: '05/24/1987' }
          ]}
        />
      </SettingRow>
      <SettingSwitch
        icon={Play}
        title={t('settings.animations')}
        note={t('settings.animationsDesc')}
        checked={settings.animations}
        onChange={settings.setAnimations}
      />
      <SettingSwitch
        icon={Gauge}
        title={t('settings.reduceEffects')}
        note={t('settings.reduceEffectsDesc')}
        checked={settings.reduceEffects}
        onChange={settings.setReduceEffects}
      />
      <SettingSwitch
        icon={BadgeCheck}
        title={t('settings.verification')}
        note={t('settings.verificationDesc')}
        checked={settings.verificationMarks}
        onChange={settings.setVerificationMarks}
      />
    </SettingsCard>
  )
}
