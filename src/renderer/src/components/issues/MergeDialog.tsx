import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeftRight, GitMerge } from 'lucide-react'
import type { MergeResolution, Person } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/notice'
import { useDateFormat } from '@/hooks/useDateFormat'
import { useRelatives } from '@/hooks/useRelatives'
import { familySearchPersonUrl, isFamilySearchId } from '@/lib/familySearchSearch'
import { cn, fullName, lifeYears, yearOf } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

type Field = keyof MergeResolution
type Side = 'kept' | 'merged'

const FIELDS: readonly Field[] = [
  'givenName',
  'patronymic',
  'surname',
  'sex',
  'birthDate',
  'birthPlace',
  'christeningDate',
  'christeningPlace',
  'deceased',
  'deathDate',
  'deathPlace',
  'burialDate',
  'burialPlace',
  'religion',
  'occupation',
  'notes',
  'profilePhotoId'
]

const snakeCase = (name: string): string => name.replace(/[A-Z]/g, (letter) => '_' + letter.toLowerCase())

/** Makes one person of two, choosing field by field where they differ. */
export function MergeDialog({
  pair,
  onClose,
  onMerged
}: {
  pair: { aId: string; bId: string }
  onClose: () => void
  onMerged: (auditSeq: number) => Promise<void>
}): JSX.Element | null {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  const peopleById = useAppStore((s) => s.peopleById)
  const relativesOf = useRelatives()

  const [swapped, setSwapped] = useState(false)
  const [choices, setChoices] = useState<Partial<Record<Field, Side>>>({})
  const [busy, setBusy] = useState(false)

  const kept = peopleById.get(swapped ? pair.bId : pair.aId)
  const merged = peopleById.get(swapped ? pair.aId : pair.bId)
  const relatives = useMemo(
    () => (kept && merged ? { kept: relativesOf(kept.id), merged: relativesOf(merged.id) } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kept, merged]
  )
  if (!kept || !merged || !relatives) return null

  const sides = { kept, merged }
  const parentIds = (side: Side): string => relatives[side].parents.map((p) => p.id).sort().join()
  const otherParents = !!parentIds('kept') && !!parentIds('merged') && parentIds('kept') !== parentIds('merged')
  /** What the kept person does not have yet comes from the other one. */
  const chosen = (field: Field): Side => choices[field] ?? (!kept[field] && merged[field] ? 'merged' : 'kept')

  const show = (person: Person, field: Field): React.ReactNode => {
    const value = person[field]
    if (field === 'sex') return t(value === 'M' ? 'person.male' : value === 'F' ? 'person.female' : 'common.unknown')
    if (field === 'deceased') return t(value ? 'common.yes' : 'common.no')
    if (!value) return '—'
    if (field === 'profilePhotoId')
      return <PersonAvatar personId={person.id} name={fullName(person)} sex={person.sex} className="h-10 w-10" />
    return field.endsWith('Date') ? formatDate(String(value)) : String(value)
  }

  const merge = async (): Promise<void> => {
    setBusy(true)
    try {
      const resolution = Object.fromEntries(
        FIELDS.map((field) => [field, sides[chosen(field)][field]])
      ) as unknown as MergeResolution
      const { auditSeq } = await window.api.duplicates.merge(kept.id, merged.id, resolution)
      onClose()
      await onMerged(auditSeq)
    } finally {
      setBusy(false)
    }
  }

  const row = 'grid grid-cols-[8.5rem_1fr_1fr] items-center gap-x-2'
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="flex max-w-3xl flex-col">
        <DialogHeader icon={GitMerge} title={t('issues.mergeTitle')} note={t('issues.mergeHint')} />
        {otherParents && <Notice>{t('issues.mergeWarnParents')}</Notice>}

        <div className="tm-card min-h-0 flex-1 overflow-y-auto px-4 pb-3 text-[13px]">
          <div className={cn(row, 'sticky top-0 z-10 -mx-4 border-b border-border/60 bg-card px-4 py-3')}>
            <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setSwapped(!swapped)}>
              <ArrowLeftRight />
              {t('issues.swap')}
            </Button>
            <Head person={kept} label={t('issues.survivor')} />
            <Head person={merged} label={t('issues.duplicate')} />
          </div>

          <div className="space-y-1 border-b border-border/60 py-3">
            {(['parents', 'spouses', 'children'] as const).map((of) => (
              <div key={of} className={cn(row, 'items-start leading-5')}>
                <span className="text-muted-foreground">{t(`person.${of}`)}</span>
                {(['kept', 'merged'] as const).map((side) => (
                  <span key={side} className="px-3">
                    {relatives[side][of]
                      .map((p) => fullName(p) + (p.birthDate ? ` (${yearOf(p.birthDate)})` : ''))
                      .join(', ') || '—'}
                  </span>
                ))}
              </div>
            ))}
          </div>

          <div className="space-y-0.5 pt-2">
            {FIELDS.filter((field) => kept[field] || merged[field]).map((field) => {
              const same = (kept[field] || null) === (merged[field] || null)
              return (
                <div key={field} className={row}>
                  <span className="text-muted-foreground">
                    {field === 'profilePhotoId'
                      ? t('issues.mergePhoto')
                      : t(`audit.field.${snakeCase(field)}`, { defaultValue: field })}
                  </span>
                  {(['kept', 'merged'] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      disabled={same}
                      aria-pressed={!same && chosen(field) === side}
                      onClick={() => setChoices((all) => ({ ...all, [field]: side }))}
                      className={cn(
                        'line-clamp-3 min-h-8 rounded-lg px-3 py-1.5 text-left leading-5',
                        same
                          ? 'cursor-default'
                          : chosen(field) === side
                            ? 'tm-chosen font-medium'
                            : 'text-muted-foreground transition-colors hover:bg-foreground/[0.05]'
                      )}
                    >
                      {show(sides[side], field)}
                    </button>
                  ))}
                </div>
              )
            })}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button busy={busy} onClick={() => void merge()}>
            <GitMerge />
            {t('issues.mergeConfirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Head({ person, label }: { person: Person; label: string }): JSX.Element {
  const { t } = useTranslation()
  const url = familySearchPersonUrl(person)
  return (
    <div className="flex min-w-0 items-center gap-2.5 px-3">
      <PersonAvatar personId={person.id} name={fullName(person)} sex={person.sex} className="h-9 w-9 shrink-0" />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{fullName(person)}</p>
        <p className="truncate text-xs text-muted-foreground">
          {[label, lifeYears(person)].filter(Boolean).join(' · ')}
          {url && isFamilySearchId(person.fsId) && (
            <>
              {' · '}
              <button
                type="button"
                title={t('person.openFamilySearch')}
                onClick={() => void window.api.app.openExternal(url)}
                className="rounded text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {person.fsId}
              </button>
            </>
          )}
        </p>
      </div>
    </div>
  )
}
