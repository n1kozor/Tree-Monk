import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Paperclip } from 'lucide-react'
import type { DocumentRecord } from '@shared/types'
import { RecordForm } from '@/components/common/RecordDialog'
import { DocumentThumb } from '@/components/documents/DocumentThumb'
import { SearchField } from '@/components/layout/Page'
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog'
import { sourcesChanged } from '@/hooks/usePersonSources'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import { filterDocuments, NO_DOCUMENT_FILTER, sortDocuments } from '@/lib/documentFilter'
import { fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

/** Some of the tree's documents, chosen by their pictures. */
export function DocumentPicker({
  from,
  chosen,
  onChange
}: {
  from: readonly DocumentRecord[]
  chosen: readonly string[]
  onChange: (ids: string[]) => void
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const [query, setQuery] = useState('')
  const namesOf = useCallback(
    (d: DocumentRecord): string[] =>
      d.personIds.flatMap((id) => {
        const person = peopleById.get(id)
        return person ? [fullName(person)] : []
      }),
    [peopleById]
  )
  const found = useMemo(() => {
    const matching = filterDocuments([...from], NO_DOCUMENT_FILTER, query, (d) => namesOf(d).join(' '))
    return sortDocuments(matching, 'newest', i18n.language)
  }, [from, query, namesOf, i18n.language])
  const { limit, sentinelRef, scrollerRef } = useGrowingLimit(found.length, query, 60)

  return (
    <div className="space-y-3">
      <SearchField autoFocus value={query} onChange={setQuery} placeholder={t('documents.search')} />
      <div ref={scrollerRef} className="-mx-1 h-[min(26rem,50vh)] overflow-y-auto p-1">
        {found.length === 0 && (
          <p className="py-16 text-center text-[13px] text-muted-foreground">{t('attach.pickEmpty')}</p>
        )}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
          {found.slice(0, limit).map((d) => {
            const on = chosen.includes(d.id)
            return (
              <DocumentThumb
                key={d.id}
                doc={d}
                chosen={on}
                attachedTo={namesOf(d)}
                onClick={() => onChange(on ? chosen.filter((id) => id !== d.id) : [...chosen, d.id])}
              />
            )
          })}
        </div>
        {limit < found.length && <div ref={sentinelRef} className="h-16" />}
      </div>
    </div>
  )
}

/** Attaches documents that are in the tree already to somebody. */
export function PickDocumentDialog({ personId, onClose }: { personId: string; onClose: () => void }): JSX.Element {
  const { t } = useTranslation()
  const documents = useAppStore((s) => s.documents)
  const [chosen, setChosen] = useState<string[]>([])
  const free = useMemo(() => documents.filter((d) => !d.personIds.includes(personId)), [documents, personId])

  const attach = async (): Promise<void> => {
    for (const id of chosen) await window.api.documents.attach(id, personId)
    await sourcesChanged()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader icon={Paperclip} title={t('attach.pickTitle')} note={t('attach.pickSubtitle')} />
        <RecordForm
          valid={chosen.length > 0}
          saveLabel={t('attach.confirmN', { count: chosen.length })}
          onSave={attach}
          onClose={onClose}
        >
          <DocumentPicker from={free} chosen={chosen} onChange={setChosen} />
        </RecordForm>
      </DialogContent>
    </Dialog>
  )
}
