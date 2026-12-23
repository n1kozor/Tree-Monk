import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pencil, Plus, Trash2, Undo2 } from 'lucide-react'
import type { AuditEntry } from '@shared/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { IconTile } from '@/components/ui/icon-tile'
import { useDateFormat } from '@/hooks/useDateFormat'
import { qualityName } from '@/lib/citationKinds'
import { eventTypeName } from '@/lib/eventType'
import { cn, fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

const LOOK = {
  create: { icon: Plus, tone: 'brand' },
  update: { icon: Pencil, tone: 'time' },
  delete: { icon: Trash2, tone: 'danger' }
} as const

/** What the names above the entry say already. */
const IN_TITLE = ['given_name', 'patronymic', 'surname', 'husband_id', 'wife_id', 'title']
const SEX: Record<string, string> = { M: 'male', F: 'female', U: 'unknown' }
/** How many changes an entry shows at first. */
const FEW = 4

/** Tells what is written in a column in words people use. */
function useColumnText(): (entity: string, column: string, value: string | null) => string | null {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  const peopleById = useAppStore((s) => s.peopleById)
  const families = useAppStore((s) => s.families)
  const documents = useAppStore((s) => s.documents)
  const nameOf = (id: string | null | undefined): string | null => {
    const person = id && peopleById.get(id)
    return person ? fullName(person) : null
  }
  return (entity, column, value) => {
    if (value === null) return null
    switch (column) {
      case 'husband_id':
      case 'wife_id':
        return nameOf(value)
      case 'family_id': {
        const family = families.find((f) => f.id === value)
        return [nameOf(family?.husbandId), nameOf(family?.wifeId)].filter(Boolean).join(' – ') || null
      }
      case 'profile_photo_id':
        return documents.find((d) => d.id === value)?.title ?? null
      case 'sex':
        return t(`sex.${SEX[value] ?? 'unknown'}`)
      case 'deceased':
      case 'illegitimate':
        return t(value === '1' ? 'common.yes' : 'common.no')
      case 'type':
        return eventTypeName(t, value)
      case 'kind':
        return t(`${entity === 'alias' ? 'aliases.kind' : 'documents.kinds'}.${value}`, { defaultValue: value })
      case 'quality':
        return qualityName(t, value)
      default:
        return /(^|_)date$/.test(column) ? formatDate(value) : value
    }
  }
}

/** A line of the history: whom it is about, what changed, when, and a way back. */
export function AuditEntryRow({ entry, onUndo }: { entry: AuditEntry; onUndo: () => void }): JSX.Element {
  const { t, i18n } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const selectPerson = useAppStore((s) => s.selectPerson)
  const textOf = useColumnText()
  const [all, setAll] = useState(false)

  const { entity, action, name, label } = entry
  const people = entry.personIds.flatMap((id) => peopleById.get(id) ?? [])
  const updated = action === 'update'
  const changes = entry.fields.flatMap(({ field, from, to }) => {
    const [before, after] = [textOf(entity, field, from), textOf(entity, field, to)]
    if (before === after) return []
    // A new or deleted row tells what is in it; a "no" there says nothing.
    if (!updated && (IN_TITLE.includes(field) || (from ?? to) === '0')) return []
    return { field, before, after }
  })
  // Somebody no longer in the tree, or another way to write a name.
  const written = name && (entity === 'alias' || !people.length) ? fullName(name) : label

  return (
    <li
      data-testid="audit-entry"
      className={cn(
        'grid grid-cols-[auto_minmax(0,2fr)_minmax(0,3fr)_auto] items-start gap-x-4 rounded-lg px-3 py-2 text-[13px] leading-5 transition-colors hover:bg-foreground/[0.03]',
        entry.undone && 'opacity-60'
      )}
    >
      <span title={t(`audit.action.${action}`)}>
        <IconTile {...LOOK[action]} size="sm" />
      </span>
      <div className="min-w-0">
        <p className="font-medium">
          {people.map((person, i) => (
            <span key={person.id}>
              {i > 0 && ' – '}
              <button
                type="button"
                onClick={() => selectPerson(person.id)}
                className="rounded text-left hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {fullName(person)}
              </button>
            </span>
          ))}
          {written && (people.length ? <span className="block font-normal">{written}</span> : written)}
        </p>
        <p className="text-xs text-muted-foreground">
          {t(`audit.entity.${entity}`, { defaultValue: entity })} · {t(`audit.action.${action}`)}
        </p>
      </div>
      <dl className="min-w-0">
        {(all ? changes : changes.slice(0, FEW)).map(({ field, before, after }) => (
          <div key={field} className="line-clamp-3 break-words">
            <dt className="inline text-muted-foreground">{t(`audit.field.${field}`, { defaultValue: field })}: </dt>
            <dd className="inline">
              {updated && (
                <>
                  {before ? <del className="text-muted-foreground">{before}</del> : '—'}
                  <span className="text-muted-foreground"> → </span>
                </>
              )}
              {(updated ? after : (after ?? before)) ?? '—'}
            </dd>
          </div>
        ))}
        {changes.length > FEW && !all && (
          <button type="button" onClick={() => setAll(true)} className="text-xs font-medium text-primary hover:underline">
            {t('audit.moreFields', { count: changes.length - FEW })}
          </button>
        )}
      </dl>
      <div className="flex items-center gap-3">
        <time className="text-xs tabular-nums text-muted-foreground">
          {timeOf(entry).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}
        </time>
        <span className="flex w-32 justify-end">
          {entry.undone ? (
            <Badge>{t('audit.undone')}</Badge>
          ) : (
            <Button variant="ghost" size="sm" data-testid="audit-undo" onClick={onUndo} className="-my-1 text-muted-foreground">
              <Undo2 />
              {t('audit.undo')}
            </Button>
          )}
        </span>
      </div>
    </li>
  )
}

/** SQLite keeps the time in UTC. */
export const timeOf = ({ ts }: AuditEntry): Date => new Date(`${ts.replace(' ', 'T')}Z`)
