import { useState, type ReactNode } from 'react'
import { Trash2, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/notice'
import { cn } from '@/lib/utils'

interface RecordFormProps {
  /** There is enough in it to be kept. */
  valid?: boolean
  saveLabel?: string
  onSave: () => Promise<unknown>
  /** Only for what exists already. */
  onDelete?: () => Promise<unknown>
  /** Called when it is done, too. */
  onClose: () => void
  children: ReactNode
}

/** Fields, and under them what to do about them. */
export function RecordForm({
  valid = true,
  saveLabel,
  onSave,
  onDelete,
  onClose,
  children
}: RecordFormProps): JSX.Element {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const finishWith = async (work: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    setError('')
    try {
      await work()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        // A form in a window opened from this one is inside it as far as React knows.
        e.stopPropagation()
        if (valid && !busy) void finishWith(onSave)
      }}
    >
      {children}
      <DialogFooter>
        {error && (
          <div role="alert" className="mb-1 w-full">
            <Notice kind="error">{error}</Notice>
          </div>
        )}
        {onDelete && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => void finishWith(onDelete)}
            className="mr-auto text-destructive hover:text-destructive"
          >
            <Trash2 />
            {t('common.delete')}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" busy={busy} disabled={!valid}>
          {saveLabel ?? t('common.save')}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** The window something is written down in, or changed. Mount it anew for each. */
export function RecordDialog({
  icon,
  title,
  note,
  wide,
  ...form
}: RecordFormProps & {
  icon: LucideIcon
  title: ReactNode
  note?: ReactNode
  wide?: boolean
}): JSX.Element {
  return (
    <Dialog open onOpenChange={(open) => !open && form.onClose()}>
      <DialogContent className={cn(wide && 'max-w-xl')}>
        <DialogHeader icon={icon} title={title} note={note} />
        <RecordForm {...form} />
      </DialogContent>
    </Dialog>
  )
}
