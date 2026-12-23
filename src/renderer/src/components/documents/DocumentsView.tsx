import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowDownUp,
  File,
  FileText,
  FileType,
  Film,
  Image as ImageIcon,
  Images,
  Link2,
  Upload,
  Users,
  type LucideIcon
} from 'lucide-react'
import type { DocumentRecord } from '@shared/types'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { toastUndo } from '@/lib/toastUndo'
import { EmptyState } from '@/components/common/EmptyState'
import { FilterChips, FilterPopover, FilterSection } from '@/components/common/filters'
import { NameDialog } from '@/components/common/NameDialog'
import { Page, PageBody, PageHeader, PageToolbar, SearchField } from '@/components/layout/Page'
import { AttachToPeopleDialog } from '@/components/person/AttachToPeopleDialog'
import { Button } from '@/components/ui/button'
import { FadeOut } from '@/components/ui/dialog'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import { canView, fileCategory, type DocCategory } from '@/lib/docCategory'
import {
  DOCUMENT_SORTS,
  filterDocuments,
  NO_DOCUMENT_FILTER,
  sortDocuments,
  type DocumentFilter,
  type DocumentSort
} from '@/lib/documentFilter'
import { formatNumber, fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { DocumentThumb } from './DocumentThumb'
import { DocumentViewerDialog } from './DocumentViewerDialog'

const TYPES: { id: DocCategory; icon: LucideIcon; label: string }[] = [
  { id: 'image', icon: ImageIcon, label: 'documents.typeImage' },
  { id: 'pdf', icon: FileText, label: 'documents.typePdf' },
  { id: 'doc', icon: FileType, label: 'documents.typeDoc' },
  { id: 'media', icon: Film, label: 'documents.typeMedia' },
  { id: 'link', icon: Link2, label: 'documents.typeLink' },
  { id: 'other', icon: File, label: 'documents.typeOther' }
]

const SORT_LABELS: Record<DocumentSort, string> = {
  newest: 'documents.sortNewest',
  oldest: 'documents.sortOldest',
  date: 'documents.sortDate',
  title: 'documents.sortTitle'
}

export function DocumentsView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const documents = useAppStore((s) => s.documents)
  const peopleById = useAppStore((s) => s.peopleById)
  const refreshDocuments = useAppStore((s) => s.refreshDocuments)
  const refreshPeople = useAppStore((s) => s.refreshPeople)
  const bumpSources = useAppStore((s) => s.bumpSources)
  const [active, setActive] = useState<DocumentRecord | null>(null)
  const [deleting, setDeleting] = useState<DocumentRecord | null>(null)
  const [renaming, setRenaming] = useState<DocumentRecord | null>(null)
  const [managing, setManaging] = useState<DocumentRecord | null>(null)

  // Open the viewer for a document chosen in the global search.
  const focusId = useAppStore((s) => s.documentFocusId)
  const focusNonce = useAppStore((s) => s.documentFocusNonce)
  useEffect(() => {
    const wanted = focusId && documents.find((d) => d.id === focusId)
    if (wanted) setActive(wanted)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusNonce])

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(NO_DOCUMENT_FILTER)
  const change = (part: Partial<DocumentFilter>): void => setFilter((f) => ({ ...f, ...part }))
  const [sort, setSort] = useState<DocumentSort>('newest')

  const namesOf = useMemo(
    () =>
      (d: DocumentRecord): string[] =>
        d.personIds.flatMap((id) => {
          const person = peopleById.get(id)
          return person ? [fullName(person)] : []
        }),
    [peopleById]
  )
  const found = useMemo(
    () =>
      sortDocuments(
        filterDocuments(documents, filter, query, (d) => [...namesOf(d), t(`documents.kinds.${d.kind}`)].join(' ')),
        sort,
        i18n.language
      ),
    [documents, filter, query, namesOf, sort, t, i18n.language]
  )
  const types = useMemo(() => {
    const present = new Set(documents.map(fileCategory))
    return TYPES.filter((type) => present.has(type.id))
  }, [documents])
  // What the viewer pages through: every picture and link among those shown.
  const viewable = useMemo(() => found.filter(canView), [found])
  const { limit, sentinelRef, scrollerRef } = useGrowingLimit(found.length, JSON.stringify([query, filter, sort]), 150)

  const importFiles = async (): Promise<void> => {
    await window.api.documents.import()
    await refreshDocuments()
  }

  const remove = async (): Promise<void> => {
    if (!deleting) return
    const refresh = (): Promise<unknown> => Promise.all([refreshDocuments(), refreshPeople()])
    const snapshot = await window.api.documents.remove(deleting.id)
    await refresh()
    setDeleting(null)
    if (snapshot) {
      toastUndo(t('delete.docDeleted'), async () => {
        await window.api.documents.restore(snapshot)
        await refresh()
      })
    }
  }

  const attached = { yes: t('documents.attached'), no: t('documents.unattachedShort') }
  const chips = filter.attached
    ? [{ key: 'attached', label: attached[filter.attached], onRemove: () => change({ attached: '' }) }]
    : []
  const importButton = (
    <Button onClick={() => void importFiles()}>
      <Upload />
      {t('documents.import')}
    </Button>
  )
  const deletingNames = deleting ? namesOf(deleting) : []

  return (
    <Page>
      <PageHeader
        view="documents"
        subtitle={
          found.length === documents.length
            ? t('documents.count', { count: documents.length })
            : t('documents.foundOf', { found: formatNumber(found.length), count: documents.length })
        }
        actions={importButton}
      />
      <PageToolbar>
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder={t('documents.search')}
            className="min-w-44 max-w-xs flex-1"
          />
          {types.length > 1 && (
            <Segmented
              aria-label={t('documents.kind')}
              value={filter.type}
              onChange={(type) => change({ type })}
              options={[
                { value: '', label: t('documents.typeAll') },
                ...types.map(({ id, icon: Icon, label }) => ({
                  value: id,
                  icon: <Icon className="h-3.5 w-3.5" />,
                  label: t(label)
                }))
              ]}
            />
          )}
          <FilterPopover count={chips.length} onClear={() => change({ attached: '' })}>
            <FilterSection title={t('documents.attachedTitle')}>
              <Segmented
                fill
                size="sm"
                aria-label={t('documents.attachedTitle')}
                value={filter.attached}
                onChange={(value) => change({ attached: value })}
                options={[
                  { value: '', label: t('documents.attachAll') },
                  { value: 'yes', label: attached.yes },
                  { value: 'no', label: attached.no }
                ]}
              />
            </FilterSection>
          </FilterPopover>
          <Select
            align="end"
            className="ml-auto"
            icon={<ArrowDownUp />}
            label={t('people.sortLabel')}
            value={sort}
            onChange={setSort}
            options={DOCUMENT_SORTS.map((value) => ({ value, label: t(SORT_LABELS[value]) }))}
          />
        </div>
        <FilterChips chips={chips} onClear={() => change({ attached: '' })} />
      </PageToolbar>

      {documents.length === 0 ? (
        <EmptyState icon={Images} title={t('documents.empty')} note={t('documents.emptyHint')}>
          {importButton}
        </EmptyState>
      ) : found.length === 0 ? (
        <EmptyState icon={Images} title={t('documents.noMatch')}>
          <Button
            variant="outline"
            onClick={() => {
              setQuery('')
              setFilter(NO_DOCUMENT_FILTER)
            }}
          >
            {t('people.clear')}
          </Button>
        </EmptyState>
      ) : (
        <PageBody ref={scrollerRef}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))] gap-3">
            {found.slice(0, limit).map((d) => (
              <DocumentThumb
                key={d.id}
                doc={d}
                // Everything else opens in the program the system has for it.
                onClick={() => (canView(d) ? setActive(d) : void window.api.documents.open(d.id))}
                onDelete={() => setDeleting(d)}
                onRename={() => setRenaming(d)}
                onManagePeople={() => setManaging(d)}
                attachedTo={namesOf(d)}
              />
            ))}
          </div>
          {limit < found.length && <div ref={sentinelRef} className="h-16" />}
        </PageBody>
      )}

      <DocumentViewerDialog list={viewable} active={active} onActiveChange={setActive} />

      <FadeOut>
        {deleting && (
          <ConfirmDialog
            open
            onOpenChange={(open) => !open && setDeleting(null)}
            title={t('delete.docTitle', { name: deleting.title || t('common.untitled') })}
            confirmLabel={t('common.delete')}
            onConfirm={remove}
          >
            {deletingNames.length > 0 ? (
              <>
                <p>{t('delete.docAttached')}</p>
                <ul className="my-2 space-y-1 rounded-xl bg-secondary/50 p-3">
                  {deletingNames.map((name, i) => (
                    <li key={i} className="flex items-center gap-2 text-foreground">
                      <Users className="h-3.5 w-3.5 text-muted-foreground" /> {name}
                    </li>
                  ))}
                </ul>
                <p>{t('delete.docConsequence')}</p>
              </>
            ) : (
              <p>{t('delete.docUnattached')}</p>
            )}
          </ConfirmDialog>
        )}
      </FadeOut>

      <NameDialog
        open={renaming !== null}
        onOpenChange={(open) => !open && setRenaming(null)}
        title={t('common.rename')}
        initial={renaming?.title ?? ''}
        placeholder={t('person.srcTitle')}
        submitLabel={t('common.save')}
        onSubmit={async (name) => {
          if (!renaming) return
          await window.api.documents.update(renaming.id, { title: name.trim() })
          setRenaming(null)
          await refreshDocuments()
        }}
      />

      <FadeOut>
        {managing && (
          <AttachToPeopleDialog
            onClose={() => setManaging(null)}
            sourcePersonId={managing.personIds[0]}
            label={managing.title?.trim() || managing.filePath}
            currentIds={managing.personIds}
            attach={(personId) => window.api.documents.attach(managing.id, personId)}
            onDetach={(personId) => window.api.documents.detach(managing.id, personId)}
            onAttached={async () => {
              await refreshDocuments()
              bumpSources()
            }}
          />
        )}
      </FadeOut>
    </Page>
  )
}
