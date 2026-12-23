import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Users } from 'lucide-react'
import { PeopleField } from '@/components/common/PeopleField'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'

/**
 * Who a document or a source belongs to. With `currentIds` those are shown, to be
 * changed; without, something was just attached to one person and may be to others.
 */
export function AttachToPeopleDialog({
  onClose,
  sourcePersonId,
  attach,
  label,
  onAttached,
  currentIds,
  onDetach
}: {
  onClose: () => void
  /** Whose relatives are offered. */
  sourcePersonId?: string
  attach: (personId: string) => Promise<void>
  /** What is attached. */
  label: string
  onAttached: () => Promise<void> | void
  currentIds?: string[]
  onDetach?: (personId: string) => Promise<void>
}): JSX.Element {
  const { t } = useTranslation()
  const [chosen, setChosen] = useState<string[]>(currentIds ?? [])
  const [busy, setBusy] = useState(false)
  const before = currentIds ?? []
  const added = chosen.filter((id) => !before.includes(id))
  const removed = before.filter((id) => !chosen.includes(id))

  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      for (const id of added) await attach(id)
      for (const id of removed) await onDetach?.(id)
      await onAttached()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader icon={Users} title={t(currentIds ? 'attach.manageTitle' : 'attach.title')} note={label} />
        <PeopleField
          value={chosen}
          onChange={setChosen}
          near={sourcePersonId}
          exclude={currentIds ? undefined : sourcePersonId}
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t(currentIds ? 'common.cancel' : 'attach.skip')}
          </Button>
          <Button onClick={() => void save()} busy={busy} disabled={!added.length && !removed.length}>
            {currentIds ? t('common.save') : t('attach.confirmN', { count: chosen.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
