import { useEffect, useState } from 'react'
import { Archive, Database, Eraser, Gauge, MapPin, RotateCcw, CircleUserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import { Segmented } from '@/components/ui/segmented'
import { useFsAccount } from '@/hooks/useFsAccount'
import { DEFAULT_QUALITY_WEIGHTS, QUALITY_FIELDS } from '@/lib/completeness'
import { isWeb } from '@/lib/demo'
import { setFsMode } from '@/lib/fsMode'
import { runPlaceStandardization } from '@/lib/standardizePlaces'
import { useAppStore } from '@/store/useAppStore'
import { QUALITY_WEIGHT_STEPS, useQualitySettings } from '@/store/useQualitySettings'
import { SettingRow, SettingsCard } from './SettingRow'

/** Copies of the data, its upkeep, and what counts as complete. */
export function DataSettings(): JSX.Element {
  const { t } = useTranslation()
  const refreshAll = useAppStore((s) => s.refreshAll)
  const fs = useFsAccount()
  const { weights, setWeight, reset } = useQualitySettings()
  const [restoring, setRestoring] = useState(false)
  const [standardizing, setStandardizing] = useState(false)
  /** An import that was cut off leaves empty people and families behind. */
  const [interrupted, setInterrupted] = useState(false)

  useEffect(() => {
    void window.api.familysearch.pending?.().then(setInterrupted).catch(() => undefined)
  }, [])

  const backUp = async (): Promise<void> => {
    const saved = await window.api.backup.create()
    if (saved) toast.success(t('settings.backupDone', { path: saved.path }))
  }
  const standardize = async (): Promise<void> => {
    setStandardizing(true)
    await runPlaceStandardization(t, refreshAll)
    setStandardizing(false)
  }
  const cleanUp = async (): Promise<void> => {
    const removed = await window.api.db.removeEmpty()
    await refreshAll()
    setInterrupted(false)
    toast.success(removed > 0 ? t('fs.cleanupDone', { count: removed }) : t('fs.cleanupNone'))
  }

  return (
    <>
      {interrupted && <Notice>{t('fs.interrupted')}</Notice>}
      <SettingsCard icon={Database} title={t('settings.sectionData')}>
        <SettingRow icon={Archive} title={t('settings.backup')} note={t('settings.backupDesc')}>
          <Button onClick={() => void backUp()}>{t('settings.backupBtn')}</Button>
        </SettingRow>
        <SettingRow icon={RotateCcw} title={t('settings.restore')} note={t('settings.restoreDesc')}>
          <Button variant="outline" onClick={() => setRestoring(true)}>
            {t('settings.restoreBtn')}
          </Button>
        </SettingRow>
        {fs.configured && (
          <SettingRow
            icon={CircleUserRound}
            title="FamilySearch"
            note={t(fs.signedIn ? 'settings.fsSignedInDesc' : 'settings.fsSignedOutDesc')}
          >
            {fs.signedIn ? (
              <Button variant="outline" onClick={() => void fs.signOut()}>
                {t('fs.signOut')}
              </Button>
            ) : (
              <Button
                variant="outline"
                busy={fs.busy}
                // Signing in here is what makes a local tree work with FamilySearch.
                onClick={() => void fs.signIn().then((ok) => ok && setFsMode(true))}
              >
                {t('fs.signInShort')}
              </Button>
            )}
          </SettingRow>
        )}
        {!isWeb() && (
          <SettingRow icon={MapPin} title={t('places.standardizeTitle')} note={t('places.standardizeDesc')}>
            <Button variant="outline" busy={standardizing} onClick={() => void standardize()}>
              {t('places.standardizeBtn')}
            </Button>
          </SettingRow>
        )}
        <SettingRow icon={Eraser} title={t('fs.cleanup')} note={t('fs.cleanupDesc')}>
          <Button variant={interrupted ? 'default' : 'outline'} onClick={() => void cleanUp()}>
            {t('common.delete')}
          </Button>
        </SettingRow>
      </SettingsCard>

      <SettingsCard
        icon={Gauge}
        title={t('quality.weightsTitle')}
        note={t('quality.weightsDesc')}
        aside={
          QUALITY_FIELDS.some((field) => weights[field] !== DEFAULT_QUALITY_WEIGHTS[field]) && (
            <Button size="sm" variant="ghost" onClick={reset}>
              {t('tree.resetLook')}
            </Button>
          )
        }
      >
        {QUALITY_FIELDS.map((field) => (
          <SettingRow key={field} title={t(`quality.field.${field}`)}>
            <Segmented
              size="sm"
              aria-label={t(`quality.field.${field}`)}
              value={weights[field]}
              onChange={(weight) => setWeight(field, weight)}
              options={QUALITY_WEIGHT_STEPS.map((weight) => ({
                value: weight,
                label: weight ? `×${weight}` : t('quality.weightOff')
              }))}
            />
          </SettingRow>
        ))}
      </SettingsCard>

      <ConfirmDialog
        open={restoring}
        onOpenChange={setRestoring}
        title={t('settings.restore')}
        confirmLabel={t('settings.restoreBtn')}
        onConfirm={() => window.api.backup.restore()}
      >
        <p>{t('settings.restoreWarning')}</p>
      </ConfirmDialog>
    </>
  )
}
