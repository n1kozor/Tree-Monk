import { useMemo, useState } from 'react'
import { FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DocumentRecord } from '@shared/types'
import { DocumentThumb } from '@/components/documents/DocumentThumb'
import { DocumentViewerDialog } from '@/components/documents/DocumentViewerDialog'
import { CitationList, useDatedCitations } from '@/components/person/CitationList'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog'
import type { PersonSourceData } from '@/hooks/usePersonSources'
import { canView } from '@/lib/docCategory'

/** How many sources there are for a fact; a click shows them. Nothing without any. */
export function FactSources({
  personId,
  sources,
  tags,
  about
}: {
  personId: string
  sources: PersonSourceData
  /** What the fact is called in the sources: BIRT, CHR, DEAT, BURI. */
  tags: readonly string[]
  about: string
}): JSX.Element | null {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [viewed, setViewed] = useState<DocumentRecord | null>(null)
  const documents = useMemo(
    () => sources.documents.filter((d) => tags.includes(sources.tags.get(d.id) ?? '')),
    [sources, tags]
  )
  const cited = useMemo(
    () => sources.citations.filter((c) => c.eventTag && tags.includes(c.eventTag)),
    [sources, tags]
  )
  const citations = useDatedCitations(personId, cited)
  const count = documents.length + citations.length
  if (!count) return null
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        title={t('person.viewSources', { count })}
        onClick={() => setOpen(true)}
        className="h-7 gap-1 px-2 tabular-nums text-primary hover:text-primary"
      >
        <FileText className="!size-3.5" />
        {count}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader icon={FileText} title={t('person.sourcesCount', { count })} note={about} />
          {documents.length > 0 && (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
              {documents.map((d) => (
                <DocumentThumb
                  key={d.id}
                  doc={d}
                  onClick={() => (canView(d) ? setViewed(d) : void window.api.documents.open(d.id))}
                />
              ))}
            </div>
          )}
          {citations.length > 0 && <CitationList citations={citations} />}
        </DialogContent>
      </Dialog>
      <DocumentViewerDialog list={documents.filter(canView)} active={viewed} onActiveChange={setViewed} />
    </>
  )
}
