import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Globe, ListOrdered } from 'lucide-react'
import { toast } from 'sonner'
import { ScopePicker, useScopedPeople, useScopeRootId } from '@/components/common/ScopePicker'
import { usePartName } from '@/components/layout/TreeParts'
import { useShownTree } from '@/hooks/useShownTree'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Field } from '@/components/ui/label'
import type { DashboardScope } from '@/lib/dashboardScope'

/**
 * Website / index export, with the circle of people to include.
 *
 * Both exports used to take the ENTIRE tree, which is rarely what someone wants
 * to hand out — a published page usually covers one bloodline, not every
 * married-in relative ever entered. The scope is chosen HERE rather than
 * inherited from the dashboard: an export is a one-off act with a lasting
 * result, and it must be obvious at the moment of export who ends up in it.
 */
export function ExportSiteDialog({
  open,
  onOpenChange,
  mode
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** `site` = the full browsable website, `index` = name + place indexes. */
  mode: 'site' | 'index'
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const [scope, setScope] = useState<DashboardScope>('all')
  // On at first: the people on a published page are read as couples and parents.
  const [spouses, setSpouses] = useState(true)
  const [busy, setBusy] = useState(false)
  const scoped = useScopedPeople(scope, spouses)
  const rooted = !!useScopeRootId()
  const { part } = useShownTree()
  const partName = usePartName()
  const count = scoped.people.length
  const site = mode === 'site'

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      // The whole tree passes nothing, so the export keeps its whole-tree behaviour
      // and never depends on a root person being set.
      const ids = scoped.isAll ? undefined : scoped.people.map((p) => p.id)
      const { export: exportSite, exportIndexes } = window.api.site
      const saved = await (site ? exportSite : exportIndexes)(i18n.language, ids)
      if (!saved) return
      toast.success(t('settings.siteExportDone', { path: saved.path }))
      onOpenChange(false)
    } catch (error) {
      toast.error(t('export.failed', { error: String(error) }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader
          icon={site ? Globe : ListOrdered}
          title={t(site ? 'settings.siteExport' : 'settings.indexExport')}
          note={t(site ? 'settings.siteExportDesc' : 'settings.indexExportDesc')}
        />

        <Field label={t('gedcom.exportScope')} note={part ? t('part.exportNote', { name: partName(part) }) : !rooted && t('dashboard.scopeNeedsRoot')}>
          <ScopePicker
            value={scope}
            onChange={setScope}
            spouses={spouses}
            onSpousesChange={setSpouses}
            disabled={busy}
          />
        </Field>

        <DialogFooter className="items-center">
          <p className="mr-auto text-[13px] tabular-nums text-muted-foreground">{t('gedcom.exportCount', { count })}</p>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void save()} disabled={count === 0} busy={busy}>
            {t('gedcom.exportBtn')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
