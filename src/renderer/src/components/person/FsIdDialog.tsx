import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TreeDeciduous } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { isFamilySearchId } from '@/lib/familySearchSearch'
import { cn } from '@/lib/utils'

/**
 * Small dialog to type (or clear) a person's FamilySearch ID by hand. Shared by
 * the side panel's FamilySearch menu and the full profile header. The value is
 * only handed back on Save / Enter; Cancel / Esc leaves the stored ID as it was.
 */
export function FsIdDialog({
  open,
  onOpenChange,
  value,
  onSave
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: string | null | undefined
  onSave: (fsId: string | null) => void
}): JSX.Element {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(value ?? '')

  // Start from the stored ID every time the dialog opens.
  useEffect(() => {
    if (open) setDraft(value ?? '')
  }, [open, value])

  const invalid = draft !== '' && !isFamilySearchId(draft)

  const commit = (): void => {
    const next = draft.trim().toUpperCase()
    if (next !== (value ?? '')) onSave(next || null)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TreeDeciduous className="h-4 w-4 text-primary" /> {t('person.fsIdLabel')}
          </DialogTitle>
        </DialogHeader>
        <div>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value.trim().toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commit()
              }
            }}
            placeholder={t('person.fsIdPlaceholder')}
            spellCheck={false}
            autoComplete="off"
            autoFocus
            className={cn(
              'w-full rounded-lg border bg-secondary/40 px-2.5 py-1.5 font-mono text-sm outline-none transition-colors focus:border-primary',
              invalid ? 'border-amber-500/60' : 'border-border'
            )}
          />
          {invalid && (
            <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">{t('person.fsIdInvalid')}</p>
          )}
        </div>
        <DialogFooter>
          <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" onClick={commit}>
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
