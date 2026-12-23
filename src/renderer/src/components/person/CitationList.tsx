import { useMemo, useState, type ReactNode } from 'react'
import { Check, Copy, Pencil, Trash2, Users, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { CitationDetail } from '@shared/types'
import { AttachToPeopleDialog } from '@/components/person/AttachToPeopleDialog'
import { EditSourceDialog } from '@/components/person/SourceDialogs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FadeOut } from '@/components/ui/dialog'
import { useDateFormat } from '@/hooks/useDateFormat'
import { sourcesChanged } from '@/hooks/usePersonSources'
import { citedFactName, qualityName } from '@/lib/citationKinds'
import { citationText, plainText } from '@/lib/citationText'
import { inferredSourceYear, sourceYear } from '@/lib/citationYear'
import { toastUndo } from '@/lib/toastUndo'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

export interface DatedCitation extends CitationDetail {
  year: number | null
  /** The year is that of the event it is about: the source itself says none. */
  inferred: boolean
}

/** Citations with the best year there is for each. */
export function useDatedCitations(personId: string, citations: readonly CitationDetail[]): DatedCitation[] {
  const person = useAppStore((s) => s.peopleById.get(personId) ?? null)
  const families = useAppStore((s) => s.families)
  return useMemo(() => {
    const weddings = families
      .filter((f) => f.husbandId === personId || f.wifeId === personId)
      .map((f) => f.marriageDate)
    return citations.map((c) => {
      const own = sourceYear(c)
      const year = own ?? inferredSourceYear(c, person, weddings)
      return { ...c, year, inferred: own === null && year !== null }
    })
  }, [citations, person, families, personId])
}

/** An address is long and says little: its beginning is enough to click on. */
const shortened = (url: string): string => {
  const text = url.replace(/^https?:\/\/(www\.)?/, '')
  return text.length > 56 ? `${text.slice(0, 55)}…` : text
}

function Linked({ text }: { text: string }): JSX.Element {
  return (
    <>
      {plainText(text)
        .split(/(https?:\/\/[^\s)]+)/g)
        .map((part, i) =>
          /^https?:\/\//.test(part) ? (
            <a
              key={i}
              href={part}
              title={part}
              target="_blank"
              rel="noreferrer"
              className="break-all text-primary hover:underline"
            >
              {shortened(part)}
            </a>
          ) : (
            part
          )
        )}
    </>
  )
}

/** Cites it once more, as it was. */
async function putBack(c: CitationDetail): Promise<void> {
  const { research } = window.api
  const here = { page: c.page, quality: c.quality, note: c.note }
  if (c.sourceId) {
    await research.attachSourceToPerson(c.sourceId, c.ownerId, c.eventTag)
    const again = (await research.citationsForPerson(c.ownerId)).find(
      (other) => other.sourceId === c.sourceId && other.eventTag === c.eventTag
    )
    if (again) await research.updateCitation(again.id, here)
  } else await research.addCitation(c.ownerId, { ...here, eventTag: c.eventTag })
  await sourcesChanged()
}

/** What is cited for somebody. Each can be copied, changed, cited for others or taken away. */
export function CitationList({ citations }: { citations: readonly DatedCitation[] }): JSX.Element {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  const [copied, setCopied] = useState<string | null>(null)
  const [editing, setEditing] = useState<CitationDetail | null>(null)
  const [sharing, setSharing] = useState<{ citation: CitationDetail; sourceId: string; ids: string[] } | null>(null)

  const nameOf = (c: CitationDetail): string => (c.sourceId && plainText(c.sourceTitle)) || t('common.untitled')

  const copy = async (c: CitationDetail): Promise<void> => {
    await navigator.clipboard.writeText(citationText(c))
    setCopied(c.id)
    setTimeout(() => setCopied(null), 1500)
  }
  const share = async (citation: CitationDetail, sourceId: string): Promise<void> => {
    setSharing({ citation, sourceId, ids: await window.api.research.peopleForSource(sourceId) })
  }
  const remove = async (c: CitationDetail): Promise<void> => {
    await window.api.research.deleteCitation(c.id)
    await sourcesChanged()
    toastUndo(t('common.deleted', { name: nameOf(c) }), () => putBack(c))
  }

  const tool = (label: string, icon: LucideIcon, onClick: () => unknown, danger?: boolean): JSX.Element => {
    const Icon = icon
    return (
      <Button
        variant="ghost"
        size="icon"
        title={label}
        onClick={() => void onClick()}
        className={cn('h-7 w-7 rounded-lg text-muted-foreground', danger && 'hover:text-destructive')}
      >
        <Icon className="!size-3.5" />
      </Button>
    )
  }
  const line = (content: ReactNode): JSX.Element => (
    <p className="text-xs leading-5 text-muted-foreground">{content}</p>
  )

  return (
    <>
      <ul className="divide-y divide-border/60">
        {citations.map((c) => {
          const day = c.recordDate && /\d{4}-\d/.test(c.recordDate) ? formatDate(c.recordDate) : null
          const place = [
            day,
            c.page && plainText(c.page),
            c.repositoryName,
            c.quality && qualityName(t, c.quality)
          ].filter(Boolean)
          return (
            <li key={c.id} className="group relative flex select-text gap-3 py-3">
              <span
                title={c.inferred ? t('person.srcYearInferred') : undefined}
                className={cn(
                  'w-11 shrink-0 text-[13px] font-semibold leading-5 tabular-nums',
                  (c.inferred || !c.year) && 'font-normal text-muted-foreground'
                )}
              >
                {c.year ? `${c.inferred ? '~' : ''}${c.year}` : '—'}
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-[13px] font-medium leading-5">
                  {c.sourceId ? <Linked text={c.sourceTitle || t('common.untitled')} /> : t('common.untitled')}
                </p>
                {c.sourceAuthor && line(<Linked text={c.sourceAuthor} />)}
                {c.sourcePublication &&
                  c.sourcePublication !== c.sourceAuthor &&
                  line(<Linked text={c.sourcePublication} />)}
                {(c.eventTag || place.length > 0) && (
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-xs leading-5 text-muted-foreground">
                    {c.eventTag && <Badge>{citedFactName(t, c.eventTag)}</Badge>}
                    {place.join(' · ')}
                  </p>
                )}
                {c.note && line(<span className="whitespace-pre-wrap">{plainText(c.note)}</span>)}
                {c.sourceText && (
                  <p className="line-clamp-4 whitespace-pre-wrap text-xs italic leading-5">{plainText(c.sourceText)}</p>
                )}
              </div>
              <div className="absolute right-0 top-2 flex rounded-lg bg-card opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                {tool(t('common.copy'), copied === c.id ? Check : Copy, () => copy(c))}
                {c.sourceId && tool(t('attach.manageTitle'), Users, () => share(c, c.sourceId!))}
                {tool(t('common.edit'), Pencil, () => setEditing(c))}
                {tool(t('common.delete'), Trash2, () => remove(c), true)}
              </div>
            </li>
          )
        })}
      </ul>
      <FadeOut>{editing && <EditSourceDialog citation={editing} onClose={() => setEditing(null)} />}</FadeOut>
      <FadeOut>
        {sharing && (
          <AttachToPeopleDialog
            sourcePersonId={sharing.citation.ownerId}
            label={nameOf(sharing.citation)}
            currentIds={sharing.ids}
            attach={(id) => window.api.research.attachSourceToPerson(sharing.sourceId, id, sharing.citation.eventTag)}
            onDetach={(id) => window.api.research.detachSourceFromPerson(sharing.sourceId, id)}
            onAttached={sourcesChanged}
            onClose={() => setSharing(null)}
          />
        )}
      </FadeOut>
    </>
  )
}
