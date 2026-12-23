import { useState } from 'react'
import { Check, NotebookPen, Save } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { SectionCard } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import type { PersonRecord } from '@/hooks/usePersonRecord'

/**
 * Free notes. They are stored when the field is left, too; but one can see that they
 * are not yet, and store them with the button or with Ctrl+Enter.
 */
export function PersonNotes({ record }: { record: PersonRecord }): JSX.Element {
  const { t } = useTranslation()
  const { person, unsaved, type, save } = record
  const [saved, setSaved] = useState(false)
  const open = unsaved('notes')
  const store = (): void => {
    if (open) void save().then(() => setSaved(true))
  }
  return (
    <SectionCard
      icon={NotebookPen}
      title={t('person.notes')}
      aside={
        open ? (
          <>
            <span className="text-xs text-amber-700 dark:text-amber-400">{t('common.unsavedChanges')}</span>
            {/* The field keeps the focus, or leaving it would store everything once more. */}
            <Button size="sm" onMouseDown={(e) => e.preventDefault()} onClick={store} title="Ctrl+Enter">
              <Save />
              {t('common.save')}
            </Button>
          </>
        ) : (
          saved && (
            <span className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
              <Check className="h-3.5 w-3.5" />
              {t('common.saved')}
            </span>
          )
        )
      }
    >
      <Textarea
        rows={4}
        aria-label={t('person.notes')}
        value={person.notes ?? ''}
        onChange={(e) => {
          type({ notes: e.target.value })
          setSaved(false)
        }}
        onBlur={store}
        onKeyDown={(e) => {
          if (!(e.ctrlKey || e.metaKey) || !['enter', 's'].includes(e.key.toLowerCase())) return
          e.preventDefault()
          store()
        }}
      />
    </SectionCard>
  )
}
