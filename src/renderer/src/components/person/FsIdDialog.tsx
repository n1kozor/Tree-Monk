import { useState } from 'react'
import { Fingerprint } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { RecordDialog } from '@/components/common/RecordDialog'
import { Input } from '@/components/ui/input'
import { Notice } from '@/components/ui/notice'
import { isFamilySearchId } from '@/lib/familySearchSearch'

/** Which person of FamilySearch this is, written in by hand. Empty: none. */
export function FsIdDialog({
  id,
  onSave,
  onClose
}: {
  id: string | null | undefined
  onSave: (id: string | null) => Promise<void>
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(id ?? '')
  return (
    <RecordDialog
      icon={Fingerprint}
      title={t('person.fsIdLabel')}
      onSave={() => onSave(draft || null)}
      onClose={onClose}
    >
      <Input
        autoFocus
        aria-label={t('person.fsIdLabel')}
        value={draft}
        onChange={(e) => setDraft(e.target.value.trim().toUpperCase())}
        placeholder={t('person.fsIdPlaceholder')}
        spellCheck={false}
        autoComplete="off"
        className="font-mono placeholder:font-sans"
      />
      {/* Kept all the same: it may be of a kind this program does not know yet. */}
      {draft && !isFamilySearchId(draft) && <Notice>{t('person.fsIdInvalid')}</Notice>}
    </RecordDialog>
  )
}
