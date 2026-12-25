import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { PersonField } from '@/components/common/PersonField'
import { ScopePicker, useScopedPeople } from '@/components/common/ScopePicker'
import { usePartName } from '@/components/layout/TreeParts'
import { useShownTree } from '@/hooks/useShownTree'
import { Button } from '@/components/ui/button'
import { Check } from '@/components/ui/check'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import type { DashboardScope } from '@/lib/dashboardScope'
import { safeFileBase } from '@/lib/fileName'
import { isDesktopApp } from '@/lib/platform'
import { fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

const SCOPE_NOTE: Record<DashboardScope, string> = {
  all: 'gedcom.scopeAllDesc',
  blood: 'gedcom.scopeBloodDesc',
  ancestors: 'gedcom.scopeAncestorsDesc',
  descendants: 'gedcom.scopeDescendantsDesc'
}
const FALLBACK_NAME = 'treemonk-export'

/**
 * GEDCOM export with options. The key feature: pick ANY starting person (not
 * just the tree's root) and a scope around them, so you can export, say, only a
 * cousin's bloodline to send to that cousin.
 */
export function ExportGedcomDialog({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
}): JSX.Element {
  const { t } = useTranslation()
  const defaultRootId = useAppStore((s) => s.defaultRootId)
  const treeRootId = useAppStore((s) => s.treeRootId)
  const { part } = useShownTree()
  const partName = usePartName()

  const [scope, setScope] = useState<DashboardScope>('all')
  const [rootId, setRootId] = useState<string>()
  // On at first: without the spouses, half the couples in the file would be torn apart.
  const [spouses, setSpouses] = useState(true)
  const [excludePrivate, setExcludePrivate] = useState(false)
  const [anonymizeLiving, setAnonymizeLiving] = useState(false)
  const [bundleMedia, setBundleMedia] = useState(false)
  /** Null until it is typed: then the file is named after the starting person. */
  const [fileName, setFileName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setRootId(part?.rootId ?? defaultRootId ?? treeRootId)
    setExcludePrivate(false)
    setAnonymizeLiving(false)
    setBundleMedia(false)
    setFileName(null)
  }, [open, part, defaultRootId, treeRootId])

  const scoped = useScopedPeople(scope, spouses, rootId)
  const count = scope === 'all' || scoped.root ? scoped.people.length : 0
  // Desktop only: a .zip with the .ged and its media/ folder, so that the pictures
  // cannot be left behind when the file moves to another machine.
  const canBundle = isDesktopApp()
  const bundle = canBundle && bundleMedia

  const startPerson = useAppStore((s) => (rootId ? s.peopleById.get(rootId) : undefined))
  const startName = startPerson ? fullName(startPerson) : ''
  const suggestedName = safeFileBase(startName && startName !== '—' ? startName : FALLBACK_NAME)

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      const saved = await window.api.gedcom.export(
        scoped.isAll ? undefined : [...scoped.ids],
        safeFileBase(fileName ?? suggestedName),
        { excludePrivate, anonymizeLiving, bundleMedia: bundle }
      )
      if (!saved) return
      const { path, mediaCount } = saved
      // The media/ folder beside a loose .ged must travel along, and nothing else
      // tells that it exists: so that message stays longer.
      if (bundle) toast.success(t('gedcom.exportedPackage', { path, count: mediaCount }))
      else if (mediaCount > 0) toast.success(t('gedcom.exportedMedia', { path, count: mediaCount }), { duration: 12000 })
      else toast.success(t('gedcom.exported', { path }))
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
        <DialogHeader icon={Download} title={t('gedcom.exportTitle')} note={t('gedcom.exportSubtitle')} />

        <Field label={t('gedcom.exportScope')} note={part ? t('part.exportNote', { name: partName(part) }) : t(SCOPE_NOTE[scope])}>
          <ScopePicker value={scope} onChange={setScope} spouses={spouses} onSpousesChange={setSpouses} hasRoot />
        </Field>

        {scope !== 'all' && (
          <Field
            label={t('gedcom.exportRoot')}
            note={
              scoped.root ? (
                t('gedcom.exportRootHint')
              ) : (
                <span className="font-medium text-amber-700 dark:text-amber-400">{t('gedcom.exportNeedRoot')}</span>
              )
            }
          >
            <PersonField className="w-full max-w-none" label={t('tree.chooseRoot')} value={rootId} onChange={setRootId} />
          </Field>
        )}

        <Field label={t('gedcom.privacyTitle')}>
          <Check
            label={t('gedcom.excludePrivate')}
            note={t('gedcom.excludePrivateHint')}
            checked={excludePrivate}
            onChange={setExcludePrivate}
          />
          <Check
            label={t('gedcom.anonymizeLiving')}
            note={t('gedcom.anonymizeLivingHint')}
            checked={anonymizeLiving}
            onChange={setAnonymizeLiving}
          />
        </Field>

        <Field label={t('gedcom.exportFileName')}>
          <div className="flex items-center gap-2">
            <Input
              aria-label={t('gedcom.exportFileName')}
              value={fileName ?? suggestedName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder={FALLBACK_NAME}
            />
            <span className="text-[13px] text-muted-foreground">{bundle ? '.zip' : '.ged'}</span>
          </div>
          {canBundle && (
            <Check
              label={t('gedcom.bundleMedia')}
              note={t('gedcom.bundleMediaHint')}
              checked={bundleMedia}
              onChange={setBundleMedia}
            />
          )}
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
