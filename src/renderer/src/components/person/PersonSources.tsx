import { useMemo, useState } from 'react'
import { ArrowDownUp, BookText, FilePlus, Library, Link2, Paperclip, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DocumentRecord } from '@shared/types'
import { NameDialog } from '@/components/common/NameDialog'
import { DocumentThumb } from '@/components/documents/DocumentThumb'
import { DocumentViewerDialog } from '@/components/documents/DocumentViewerDialog'
import { AttachToPeopleDialog } from '@/components/person/AttachToPeopleDialog'
import { CitationList, useDatedCitations, type DatedCitation } from '@/components/person/CitationList'
import { PickDocumentDialog } from '@/components/person/PickDocumentDialog'
import { AddSourceDialog } from '@/components/person/SourceDialogs'
import { AddButton } from '@/components/ui/add-button'
import { Button } from '@/components/ui/button'
import { SectionCard } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import { Select } from '@/components/ui/select'
import { sourcesChanged, type PersonSourceData } from '@/hooks/usePersonSources'
import { plainText } from '@/lib/citationText'
import { canView } from '@/lib/docCategory'
import { toastUndo } from '@/lib/toastUndo'
import { cn } from '@/lib/utils'

const ORDERS = ['year-asc', 'year-desc', 'title'] as const
type Order = (typeof ORDERS)[number]

/** Those whose year nobody knows come last, whichever way the years run. */
function inOrder(citations: DatedCitation[], order: Order): DatedCitation[] {
  const byTitle = (a: DatedCitation, b: DatedCitation): number =>
    plainText(a.sourceTitle).localeCompare(plainText(b.sourceTitle))
  return [...citations].sort((a, b) => {
    if (order === 'title' || a.year === b.year) return byTitle(a, b)
    if (a.year === null || b.year === null) return a.year === null ? 1 : -1
    return order === 'year-asc' ? a.year - b.year : b.year - a.year
  })
}

/** What was just added to somebody may belong to others, too. */
interface ForOthers {
  label: string
  attach: (personId: string) => Promise<void>
}

/** Everything that proves something about a person: documents and citations. */
export function PersonSources({ personId, sources }: { personId: string; sources: PersonSourceData }): JSX.Element {
  const { t } = useTranslation()
  const [viewed, setViewed] = useState<DocumentRecord | null>(null)
  const [renaming, setRenaming] = useState<DocumentRecord | null>(null)
  const [sharing, setSharing] = useState<DocumentRecord | null>(null)
  const [adding, setAdding] = useState<'link' | 'existing' | 'source' | null>(null)
  const [forOthers, setForOthers] = useState<ForOthers | null>(null)
  const [dropping, setDropping] = useState(false)
  const [order, setOrder] = useState<Order>('year-asc')
  const { documents, tags } = sources
  const dated = useDatedCitations(personId, sources.citations)
  const citations = useMemo(() => inOrder(dated, order), [dated, order])

  const nameOf = (d: DocumentRecord): string => d.title.trim() || t('common.untitled')
  const added = async (files: DocumentRecord[]): Promise<void> => {
    if (!files.length) return
    await sourcesChanged()
    setForOthers({
      label: files.length === 1 ? nameOf(files[0]) : t('attach.nItems', { count: files.length }),
      attach: async (id) => {
        for (const file of files) await window.api.documents.attach(file.id, id)
      }
    })
  }
  const drop = async (e: React.DragEvent): Promise<void> => {
    e.preventDefault()
    setDropping(false)
    const paths = [...e.dataTransfer.files].map((file) => window.api.app.pathForFile(file)).filter(Boolean)
    if (paths.length) await added(await window.api.documents.importPaths(paths, personId))
  }
  const detach = async (d: DocumentRecord): Promise<void> => {
    const tag = tags.get(d.id)
    await window.api.documents.detach(d.id, personId)
    await sourcesChanged()
    toastUndo(t('common.unlinked', { name: nameOf(d) }), () =>
      window.api.documents.attach(d.id, personId, tag).then(sourcesChanged)
    )
  }

  return (
    <div className="space-y-4">
      <SectionCard
        icon={Paperclip}
        title={t('documents.title')}
        aside={
          <div className="flex flex-wrap justify-end">
            <Button variant="ghost" size="sm" className="gap-1.5 px-2.5" onClick={() => setAdding('existing')}>
              <Library />
              {t('attach.linkExisting')}
            </Button>
            <Button variant="ghost" size="sm" className="gap-1.5 px-2.5" onClick={() => setAdding('link')}>
              <Link2 />
              {t('person.addLink')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5 px-2.5"
              onClick={() => void window.api.documents.import(personId).then(added)}
            >
              <FilePlus />
              {t('person.addFile')}
            </Button>
          </div>
        }
      >
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDropping(true)
          }}
          onDragLeave={() => setDropping(false)}
          onDrop={(e) => void drop(e)}
          className={cn('rounded-xl transition-shadow', dropping && 'ring-2 ring-primary ring-offset-4 ring-offset-card')}
        >
          {documents.length > 0 ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
              {documents.map((d) => (
                <DocumentThumb
                  key={d.id}
                  doc={d}
                  onClick={() => (canView(d) ? setViewed(d) : void window.api.documents.open(d.id))}
                  onRename={() => setRenaming(d)}
                  onManagePeople={() => setSharing(d)}
                  onDelete={() => void detach(d)}
                  deleteLabel={t('attach.remove')}
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-8 text-center text-[13px] text-muted-foreground">
              <Upload className="h-5 w-5" />
              {t('person.sourcesDrop')}
            </div>
          )}
        </div>
      </SectionCard>

      <SectionCard
        icon={BookText}
        title={t('person.citations')}
        note={!citations.length && t('person.noCitations')}
        aside={
          <>
            {citations.length > 1 && (
              <Select
                align="end"
                icon={<ArrowDownUp className="h-4 w-4" />}
                label={t('person.sortBy')}
                value={order}
                onChange={setOrder}
                options={[
                  { value: 'year-asc', label: t('person.sortYearAsc') },
                  { value: 'year-desc', label: t('person.sortYearDesc') },
                  { value: 'title', label: t('person.sortTitle') }
                ]}
              />
            )}
            <AddButton onClick={() => setAdding('source')}>{t('person.addSource')}</AddButton>
          </>
        }
        bodyClassName="pb-2 pt-0"
      >
        {citations.length > 0 && <CitationList citations={citations} />}
      </SectionCard>

      <DocumentViewerDialog list={documents.filter(canView)} active={viewed} onActiveChange={setViewed} />
      <NameDialog
        open={adding === 'link'}
        onOpenChange={() => setAdding(null)}
        title={t('person.addLink')}
        placeholder="https://…"
        submitLabel={t('common.add')}
        onSubmit={(url) => void window.api.documents.createLink(url, '', personId).then((d) => added(d ? [d] : []))}
      />
      <NameDialog
        open={!!renaming}
        onOpenChange={() => setRenaming(null)}
        title={t('common.rename')}
        initial={renaming?.title}
        placeholder={t('person.srcTitle')}
        submitLabel={t('common.save')}
        onSubmit={(title) => {
          if (renaming) void window.api.documents.update(renaming.id, { title }).then(sourcesChanged)
        }}
      />
      <FadeOut>
        {adding === 'existing' && <PickDocumentDialog personId={personId} onClose={() => setAdding(null)} />}
      </FadeOut>
      <FadeOut>
        {adding === 'source' && (
          <AddSourceDialog
            personId={personId}
            sources={sources}
            onCreated={(sourceId, label, tag) =>
              setForOthers({ label, attach: (id) => window.api.research.attachSourceToPerson(sourceId, id, tag) })
            }
            onClose={() => setAdding(null)}
          />
        )}
      </FadeOut>
      <FadeOut>
        {forOthers && (
          <AttachToPeopleDialog
            sourcePersonId={personId}
            label={forOthers.label}
            attach={forOthers.attach}
            onAttached={sourcesChanged}
            onClose={() => setForOthers(null)}
          />
        )}
      </FadeOut>
      <FadeOut>
        {sharing && (
          <AttachToPeopleDialog
            sourcePersonId={personId}
            label={nameOf(sharing)}
            currentIds={sharing.personIds}
            attach={(id) => window.api.documents.attach(sharing.id, id)}
            onDetach={(id) => window.api.documents.detach(sharing.id, id)}
            onAttached={sourcesChanged}
            onClose={() => setSharing(null)}
          />
        )}
      </FadeOut>
    </div>
  )
}
