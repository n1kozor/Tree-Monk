import { useEffect, useMemo, useState } from 'react'
import { BookText, FilePlus, FileText, Library, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { normalizeDate } from '@shared/dates'
import type { CitationDetail, CitationEdit, Source } from '@shared/types'
import { DateInput } from '@/components/common/DateInput'
import { RecordDialog, RecordForm } from '@/components/common/RecordDialog'
import { SearchField } from '@/components/layout/Page'
import { DocumentPicker } from '@/components/person/PickDocumentDialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { ListRow } from '@/components/ui/list-row'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useDateFormat } from '@/hooks/useDateFormat'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import { sourcesChanged, type PersonSourceData } from '@/hooks/usePersonSources'
import { CITED_FACTS, citedFactName, QUALITIES, qualityName, qualityOf } from '@/lib/citationKinds'
import { plainText } from '@/lib/citationText'
import { norm } from '@/lib/nameMatch'
import { useAppStore } from '@/store/useAppStore'

type Fields = Record<keyof CitationEdit, string>

const fieldsOf = (c: Partial<CitationDetail>): Fields => ({
  sourceTitle: c.sourceTitle ?? '',
  sourceAuthor: c.sourceAuthor ?? '',
  sourcePublication: c.sourcePublication ?? '',
  sourceText: c.sourceText ?? '',
  recordDate: c.recordDate ?? '',
  eventTag: c.eventTag ?? '',
  page: c.page ?? '',
  quality: c.quality ?? '',
  note: c.note ?? ''
})

const written = ({ sourceTitle, recordDate, ...rest }: Fields): CitationEdit => ({
  sourceTitle: sourceTitle.trim(),
  recordDate: normalizeDate(recordDate) || null,
  ...Object.fromEntries(Object.entries(rest).map(([field, text]) => [field, text.trim() || null]))
})

function SourceFields({ value, onChange }: { value: Fields; onChange: (value: Fields) => void }): JSX.Element {
  const { t } = useTranslation()
  const text = (field: keyof Fields): { value: string; onChange: (e: { target: { value: string } }) => void } => ({
    value: value[field],
    onChange: (e) => onChange({ ...value, [field]: e.target.value })
  })
  // One that came from a file under another name keeps it.
  const tags = [...new Set(['', ...CITED_FACTS, value.eventTag])]
  return (
    <>
      <Field label={t('person.srcTitle')}>
        <Input autoFocus {...text('sourceTitle')} />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t('person.srcDate')}>
          <DateInput
            value={value.recordDate}
            onValueChange={(recordDate) => onChange({ ...value, recordDate })}
            placeholder="1850"
          />
        </Field>
        <Field label={t('person.srcEvent')}>
          <Select
            className="w-full"
            label={t('person.srcEvent')}
            value={value.eventTag}
            onChange={(eventTag) => onChange({ ...value, eventTag })}
            options={tags.map((tag) => ({
              value: tag,
              label: tag ? citedFactName(t, tag) : '—'
            }))}
          />
        </Field>
        <Field label={t('person.srcQuality')}>
          <Select
            className="w-full"
            label={t('person.srcQuality')}
            value={qualityOf(value.quality)}
            onChange={(quality) => onChange({ ...value, quality })}
            options={[{ value: '', label: '—' }, ...QUALITIES.map((q) => ({ value: q, label: qualityName(t, q) }))]}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('person.srcAuthor')}>
          <Input {...text('sourceAuthor')} />
        </Field>
        <Field label={t('person.srcPage')}>
          <Input {...text('page')} />
        </Field>
      </div>
      <Field label={t('person.srcPublication')}>
        <Input {...text('sourcePublication')} placeholder="https://…" />
      </Field>
      <Field label={t('person.srcNote')}>
        <Textarea rows={2} className="min-h-0" {...text('note')} />
      </Field>
      <Field label={t('person.srcText')}>
        <Textarea rows={3} {...text('sourceText')} />
      </Field>
    </>
  )
}

/** Changes a source, for everybody it is cited for, and what is said about it here. */
export function EditSourceDialog({
  citation,
  onClose
}: {
  citation: CitationDetail
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const [fields, setFields] = useState(() => fieldsOf(citation))
  return (
    <RecordDialog
      icon={BookText}
      title={t('person.editSource')}
      wide
      valid={!!fields.sourceTitle.trim()}
      onSave={async () => {
        await window.api.research.updateCitation(citation.id, written(fields))
        await sourcesChanged()
      }}
      onClose={onClose}
    >
      <SourceFields value={fields} onChange={setFields} />
    </RecordDialog>
  )
}

/** The sources the tree knows already, less those cited here. */
function SourcePicker({
  exclude,
  onPick
}: {
  exclude: ReadonlySet<string | null>
  onPick: (source: Source) => void
}): JSX.Element {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  const [sources, setSources] = useState<Source[] | null>(null)
  const [query, setQuery] = useState('')
  useEffect(() => void window.api.research.listSources().then(setSources), [])

  const found = useMemo(() => {
    const words = norm(query).split(/\s+/).filter(Boolean)
    return (sources ?? []).filter((s) => {
      if (exclude.has(s.id)) return false
      const text = norm([s.title, s.author, s.publication].filter(Boolean).join(' '))
      return words.every((word) => text.includes(word))
    })
  }, [sources, query, exclude])
  const { limit, sentinelRef, scrollerRef } = useGrowingLimit(found.length, query, 60)

  return (
    <div className="space-y-3">
      <SearchField autoFocus value={query} onChange={setQuery} placeholder={t('person.srcSearchPlaceholder')} />
      <div ref={scrollerRef} className="-mx-3 h-[min(24rem,50vh)] overflow-y-auto">
        {sources && !found.length && (
          <p className="py-16 text-center text-[13px] text-muted-foreground">
            {t(sources.length ? 'person.srcNoMatch' : 'person.srcNoneYet')}
          </p>
        )}
        {found.slice(0, limit).map((s) => {
          const more = [formatDate(s.recordDate), s.author].filter(Boolean).join(' · ')
          return (
            <ListRow key={s.id} onClick={() => onPick(s)} className="items-start">
              <BookText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 leading-5">
                <span className="line-clamp-2 font-medium">{plainText(s.title) || t('common.untitled')}</span>
                {more && <span className="line-clamp-1 text-xs leading-5 text-muted-foreground">{plainText(more)}</span>}
              </span>
            </ListRow>
          )
        })}
        {limit < found.length && <div ref={sentinelRef} className="h-12" />}
      </div>
    </div>
  )
}

type Way = 'new' | 'existing' | 'document'

/**
 * Adds a source: a new one, one that is in the tree already or, where it is about a
 * certain fact, a document.
 */
export function AddSourceDialog({
  personId,
  sources,
  tag,
  about,
  onCreated,
  onClose
}: {
  personId: string
  sources: PersonSourceData
  /** The fact it is about; without one, about the person. */
  tag?: string
  /** What that fact is called. */
  about?: string
  /** A new one was written down. */
  onCreated?: (sourceId: string, title: string, tag: string | null) => void
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const documents = useAppStore((s) => s.documents)
  const [way, setWay] = useState<Way>('new')
  const [fields, setFields] = useState(() => fieldsOf({ eventTag: tag }))
  const [chosen, setChosen] = useState<string[]>([])
  const cited = useMemo(
    () => new Set(sources.citations.filter((c) => (c.eventTag ?? null) === (tag ?? null)).map((c) => c.sourceId)),
    [sources.citations, tag]
  )
  const free = useMemo(
    () => documents.filter((d) => sources.tags.get(d.id) !== tag),
    [documents, sources.tags, tag]
  )

  const create = async (): Promise<void> => {
    const citation = await window.api.research.addCitation(personId, written(fields))
    await sourcesChanged()
    if (citation.sourceId) onCreated?.(citation.sourceId, fields.sourceTitle.trim(), citation.eventTag)
  }
  const cite = async (source: Source): Promise<void> => {
    await window.api.research.attachSourceToPerson(source.id, personId, tag ?? null)
    await sourcesChanged()
    onClose()
  }
  const attach = async (ids: readonly string[]): Promise<void> => {
    for (const id of ids) await window.api.documents.attach(id, personId, tag)
    await sourcesChanged()
  }
  const importFiles = async (): Promise<void> => {
    const files = await window.api.documents.import(personId)
    if (!files.length) return
    await attach(files.map((d) => d.id))
    onClose()
  }

  const ways: Way[] = tag ? ['new', 'existing', 'document'] : ['new', 'existing']
  const looks = {
    new: { label: t('person.srcAddNew'), icon: FilePlus },
    existing: { label: t('person.srcUseExisting'), icon: Library },
    document: { label: t('person.srcDoc'), icon: FileText }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader icon={BookText} title={t('person.addSource')} note={about} />
        <Segmented
          fill
          aria-label={t('person.addSource')}
          value={way}
          onChange={setWay}
          options={ways.map((value) => {
            const { label, icon: Icon } = looks[value]
            return { value, label, icon: <Icon className="h-4 w-4" /> }
          })}
        />
        {way === 'new' && (
          <RecordForm valid={!!fields.sourceTitle.trim()} onSave={create} onClose={onClose}>
            <SourceFields value={fields} onChange={setFields} />
          </RecordForm>
        )}
        {way === 'existing' && <SourcePicker exclude={cited} onPick={(source) => void cite(source)} />}
        {way === 'document' && (
          <RecordForm
            valid={chosen.length > 0}
            saveLabel={t('attach.confirmN', { count: chosen.length })}
            onSave={() => attach(chosen)}
            onClose={onClose}
          >
            <div className="relative">
              <DocumentPicker from={free} chosen={chosen} onChange={setChosen} />
              <Button
                type="button"
                variant="outline"
                onClick={() => void importFiles()}
                className="absolute right-0 top-0"
              >
                <Upload />
                {t('person.srcImportFile')}
              </Button>
            </div>
          </RecordForm>
        )}
      </DialogContent>
    </Dialog>
  )
}
