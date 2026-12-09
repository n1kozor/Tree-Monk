import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Check, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

/**
 * Free-text notes with an explicit Save button. Clicking outside still saves
 * (as before), but the button, the "unsaved" hint and Ctrl+Enter / Ctrl+S make
 * saving visible instead of relying on a click elsewhere. Typed text that was
 * never saved is flushed when the editor goes away (person switch, view close).
 * Give it `key={person.id}` so a different person starts clean.
 */
export function NotesEditor({
  value,
  onChange,
  onSave,
  rows = 4
}: {
  value: string
  onChange: (value: string) => void
  /** Persists the current value; the parent already holds it via onChange. */
  onSave: () => Promise<void> | void
  rows?: number
}): JSX.Element {
  const { t } = useTranslation()
  const [dirty, setDirty] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  // Refs mirror the latest state/props for the unmount flush below.
  const dirtyRef = useRef(false)
  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave
  const flashTimer = useRef<number | undefined>(undefined)

  const markDirty = (v: boolean): void => {
    dirtyRef.current = v
    setDirty(v)
  }

  const commit = async (): Promise<void> => {
    if (!dirtyRef.current) return
    markDirty(false)
    try {
      await onSaveRef.current()
      setJustSaved(true)
      window.clearTimeout(flashTimer.current)
      flashTimer.current = window.setTimeout(() => setJustSaved(false), 2500)
    } catch (err) {
      markDirty(true)
      toast.error(String(err))
    }
  }

  useEffect(
    () => () => {
      window.clearTimeout(flashTimer.current)
      if (dirtyRef.current) {
        dirtyRef.current = false
        void onSaveRef.current()
      }
    },
    []
  )

  return (
    <div>
      <Textarea
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          markDirty(true)
          setJustSaved(false)
        }}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && (e.key === 'Enter' || e.key.toLowerCase() === 's')) {
            e.preventDefault()
            void commit()
          }
        }}
        rows={rows}
        className={cn(dirty && 'border-amber-500/60 focus-visible:border-amber-500/60')}
      />
      <div className="mt-1.5 flex min-h-7 items-center justify-end gap-2">
        {dirty ? (
          <span className="text-xs text-amber-600 dark:text-amber-400">{t('common.unsavedChanges')}</span>
        ) : justSaved ? (
          <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
            <Check className="h-3.5 w-3.5" /> {t('common.saved')}
          </span>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant={dirty ? 'default' : 'outline'}
          disabled={!dirty}
          // Keep focus in the textarea so its blur doesn't save a second time.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void commit()}
          title={`${t('common.save')} (Ctrl+Enter)`}
          className="h-7 gap-1.5 px-2.5 text-xs"
        >
          <Save className="h-3.5 w-3.5" />
          {t('common.save')}
        </Button>
      </div>
    </div>
  )
}
