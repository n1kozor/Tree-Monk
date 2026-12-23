import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Check } from 'lucide-react'
import { religionConceptOf, religionLabel } from '@shared/religionConcepts'
import type { ValueCount, ValueKind } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { formatNumber } from '@/lib/utils'
import { TargetPicker, UnifyPreview, spelling, type Target } from './unifyParts'
import { useUnify } from './useUnify'
import { KIND_ICON } from './issuesShared'

/** One spelling for several values chosen by hand, or another one for a single value. */
export function UnifyDialog({
  kind,
  values,
  all,
  onClose,
  onDone
}: {
  kind: ValueKind
  values: readonly ValueCount[]
  /** Every value of the kind, to tell when the new spelling is already in use. */
  all: readonly ValueCount[]
  onClose: () => void
  onDone: () => void
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const unify = useUnify(kind)
  const [list] = useState(() => [...values].sort((a, b) => b.count - a.count))
  const rename = list.length === 1

  /** The dictionary's word for it, if all of them mean the same denomination. */
  const [dictionaryForm] = useState(() => {
    if (kind !== 'religion') return null
    const [first, ...rest] = list.map((v) => religionConceptOf(v.value)?.id)
    return first && rest.every((id) => id === first) ? religionLabel(first, i18n.language) : null
  })
  const [target, setTarget] = useState<Target>(
    rename ? { offered: null, own: list[0].value } : { offered: dictionaryForm ?? list[0].value, own: '' }
  )
  const [busy, setBusy] = useState(false)

  const to = spelling(target)
  const from = list.filter((v) => v.value !== to)
  const inUse = all.find((v) => v.value === to && !list.includes(v))

  const apply = async (): Promise<void> => {
    setBusy(true)
    try {
      await unify(
        from.map((v) => v.value),
        to
      )
      onDone()
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader
          icon={KIND_ICON[kind]}
          title={t(rename ? 'issues.cleanup.dialogRenameTitle' : 'issues.cleanup.dialogMergeTitle')}
          note={t('issues.cleanup.dialogHint')}
        />
        <section>
          <h3 className="tm-heading mb-1.5">{t(rename ? 'issues.cleanup.dialogFromOne' : 'issues.cleanup.dialogFrom')}</h3>
          <ul className="max-h-40 space-y-1 overflow-y-auto text-[13px]">
            {list.map((v) => (
              <li key={v.value} className="flex gap-3">
                <span className="min-w-0 flex-1 truncate">{v.value}</span>
                <span className="tabular-nums text-muted-foreground">{formatNumber(v.count)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3 className="tm-heading mb-1.5">{t('issues.cleanup.target')}</h3>
          <div className="-mx-2">
            <TargetPicker
              options={rename ? [] : list.map((v) => v.value)}
              dictionaryForm={dictionaryForm}
              value={target}
              onChange={setTarget}
            />
          </div>
          {inUse && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              {t('issues.cleanup.targetExists', { count: inUse.count })}
            </p>
          )}
        </section>
        <UnifyPreview
          kind={kind}
          from={from}
          to={to}
          hint={t(to ? 'issues.cleanup.nothingChanges' : 'issues.cleanup.needTarget')}
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button busy={busy} disabled={!to || !from.length} onClick={() => void apply()}>
            <Check />
            {t(rename ? 'issues.cleanup.applyRename' : 'issues.cleanup.apply', {
              count: from.reduce((sum, v) => sum + v.count, 0)
            })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
