import { useState } from 'react'
import { ArrowLeftRight, FileText, Globe, ListOrdered, Table } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ExportGedcomDialog } from '@/components/common/ExportGedcomDialog'
import { ExportSiteDialog } from '@/components/common/ExportSiteDialog'
import { Button } from '@/components/ui/button'
import { useFsMode } from '@/hooks/useFsMode'
import { importGedcom } from '@/lib/importGedcom'
import { useAppStore } from '@/store/useAppStore'
import { SettingRow, SettingsCard } from './SettingRow'

/** Everything that can be read in, and written out for other programs and people. */
export function TransferSettings(): JSX.Element {
  const { t } = useTranslation()
  // A FamilySearch tree is fed by FamilySearch only.
  const canImport = !useFsMode()
  const [exporting, setExporting] = useState<'gedcom' | 'site' | 'index' | null>(null)

  const importTable = async (): Promise<void> => {
    const result = await window.api.csv.import()
    if (!result) return
    toast.success(t('settings.csvImported', { count: result.created }))
    await useAppStore.getState().refreshAll()
  }
  const exportButton = (what: typeof exporting): JSX.Element => (
    <Button variant="outline" onClick={() => setExporting(what)}>
      {t('topbar.export')}
    </Button>
  )
  const close = (open: boolean): void => {
    if (!open) setExporting(null)
  }

  return (
    <>
      <SettingsCard icon={ArrowLeftRight} title={t('settings.sectionImportExport')}>
        {canImport && (
          <>
            <SettingRow icon={FileText} title={t('settings.gedcomImport')} note={t('settings.gedcomImportDesc')}>
              <Button variant="outline" onClick={() => void importGedcom(t)}>
                {t('topbar.import')}
              </Button>
            </SettingRow>
            <SettingRow icon={Table} title={t('settings.csvImport')} note={t('settings.csvImportDesc')}>
              <Button variant="outline" onClick={() => void importTable()}>
                {t('topbar.import')}
              </Button>
            </SettingRow>
          </>
        )}
        <SettingRow icon={FileText} title={t('settings.gedcomExport')} note={t('settings.gedcomExportDesc')}>
          {exportButton('gedcom')}
        </SettingRow>
        <SettingRow icon={Globe} title={t('settings.siteExport')} note={t('settings.siteExportDesc')}>
          {exportButton('site')}
        </SettingRow>
        <SettingRow icon={ListOrdered} title={t('settings.indexExport')} note={t('settings.indexExportDesc')}>
          {exportButton('index')}
        </SettingRow>
      </SettingsCard>

      <ExportGedcomDialog open={exporting === 'gedcom'} onOpenChange={close} />
      <ExportSiteDialog
        open={exporting === 'site' || exporting === 'index'}
        onOpenChange={close}
        mode={exporting === 'index' ? 'index' : 'site'}
      />
    </>
  )
}
