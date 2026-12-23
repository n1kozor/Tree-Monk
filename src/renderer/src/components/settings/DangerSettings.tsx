import { useState } from 'react'
import { Trash2, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { clearStartChoice } from '@/lib/fsMode'
import { SettingRow, SettingsCard } from './SettingRow'

/** What cannot be taken back. */
export function DangerSettings(): JSX.Element {
  const { t } = useTranslation()
  const [asking, setAsking] = useState(false)
  return (
    <>
      <SettingsCard icon={TriangleAlert} tone="danger" title={t('settings.sectionDanger')}>
        <SettingRow icon={Trash2} title={t('settings.reset')} note={t('settings.resetDesc')}>
          <Button variant="destructive" onClick={() => setAsking(true)}>
            {t('settings.resetBtn')}
          </Button>
        </SettingRow>
      </SettingsCard>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('settings.reset')}
        confirmLabel={t('settings.resetBtn')}
        onConfirm={async () => {
          // An empty tree starts with the choice of where its people come from.
          clearStartChoice()
          await window.api.db.wipe()
        }}
      >
        <p>{t('settings.resetWarning')}</p>
      </ConfirmDialog>
    </>
  )
}
