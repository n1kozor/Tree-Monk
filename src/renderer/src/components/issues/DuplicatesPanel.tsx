import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { CalendarDays, GitMerge, Heart, MapPin, RefreshCw, Users, Users2, X, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { cn, fullName, yearOf } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import type { DuplicateCandidate, Person } from '@shared/types'
import { MergeDialog } from './MergeDialog'
import { Empty } from './issuesShared'

interface CandMeta {
  span: string
  place: string
  parents: string[]
  spouses: string[]
}

/** Possible duplicate people, side by side with what tells them apart. */
export function DuplicatesPanel({
  dups,
  loading,
  onScan,
  onDismissed,
  onDataChanged
}: {
  dups: DuplicateCandidate[] | null
  loading: boolean
  onScan: () => Promise<void>
  /** A pair was marked "not a duplicate". */
  onDismissed: (c: DuplicateCandidate) => void
  /** After a merge (or its undo): refresh the store and rescan. */
  onDataChanged: () => Promise<void>
}): JSX.Element {
  const { t } = useTranslation()
  const selectPerson = useAppStore((s) => s.selectPerson)
  const families = useAppStore((s) => s.families)
  const peopleById = useAppStore((s) => s.peopleById)
  const [mergePair, setMergePair] = useState<{ aId: string; bId: string } | null>(null)

  // Parent/spouse lookups so each candidate can show WHO they really are — the
  // key disambiguator when many people share the exact same name.
  const famIndex = useMemo(() => {
    const parentsOf = new Map<string, string[]>()
    const spousesOf = new Map<string, string[]>()
    for (const f of families) {
      const par = [f.husbandId, f.wifeId].filter((x): x is string => !!x)
      for (const cid of f.childIds) parentsOf.set(cid, par)
      if (f.husbandId && f.wifeId) {
        spousesOf.set(f.husbandId, [...(spousesOf.get(f.husbandId) ?? []), f.wifeId])
        spousesOf.set(f.wifeId, [...(spousesOf.get(f.wifeId) ?? []), f.husbandId])
      }
    }
    return { parentsOf, spousesOf }
  }, [families])
  const nameById = (id: string): string => {
    const p = peopleById.get(id)
    return p ? fullName(p) : '—'
  }
  const candMeta = (p: Person): CandMeta => {
    const by = yearOf(p.birthDate)
    const dy = yearOf(p.deathDate)
    return {
      span: by || dy ? `${by ?? '?'} – ${dy ?? '?'}` : '',
      place: (p.birthPlace ?? '').split(',')[0].trim(),
      parents: (famIndex.parentsOf.get(p.id) ?? []).map(nameById),
      spouses: (famIndex.spousesOf.get(p.id) ?? []).map(nameById)
    }
  }

  const dismiss = async (c: DuplicateCandidate): Promise<void> => {
    await window.api.duplicates.dismiss(c.aId, c.bId)
    window.dispatchEvent(new Event('sanity-changed'))
    onDismissed(c)
  }

  const onMerged = async (auditSeq: number): Promise<void> => {
    toast.success(t('issues.merged'), {
      duration: 8000,
      action: {
        label: t('audit.undo'),
        onClick: () => void window.api.audit.revert(auditSeq).then(() => onDataChanged())
      }
    })
    await onDataChanged()
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border/40 px-4 py-2.5">
        <p className="min-w-0 truncate text-xs text-muted-foreground">{t('issues.duplicatesHint')}</p>
        <Button size="sm" variant="outline" className="shrink-0 gap-2" onClick={() => void onScan()} disabled={loading}>
          <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
          {t('issues.scanDuplicates')}
        </Button>
      </div>
      {!dups || dups.length === 0 ? (
        <Empty icon={<Users2 className="h-10 w-10 text-muted-foreground/50" />} text={t('issues.duplicatesNone')} />
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-1.5 p-4">
            {dups.map((c) => {
              const a = peopleById.get(c.aId)
              const b = peopleById.get(c.bId)
              if (!a || !b) return null
              const ma = candMeta(a)
              const mb = candMeta(b)
              const diff = {
                span: ma.span !== mb.span,
                place: ma.place !== mb.place,
                parents: ma.parents.join('|') !== mb.parents.join('|'),
                spouses: ma.spouses.join('|') !== mb.spouses.join('|')
              }
              return (
                <div key={c.aId + c.bId} className="overflow-hidden rounded-2xl border border-border/40 bg-secondary/40 shadow-sm backdrop-blur-sm">
                  {/* Header: confidence + why-matched + actions */}
                  <div className="flex flex-wrap items-center gap-2 border-b border-border/40 bg-secondary/30 px-3 py-1.5">
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                        c.score >= 80 ? 'bg-destructive/15 text-destructive' : 'bg-primary/15 text-primary'
                      )}
                    >
                      {c.score}%
                    </span>
                    <span className="flex flex-wrap gap-1">
                      {c.reasons.map((r) => (
                        <span key={r} className="rounded bg-secondary/50 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {t(`issues.reason.${r}`, { defaultValue: r })}
                        </span>
                      ))}
                    </span>
                    <span className="ml-auto flex items-center gap-1">
                      <Button size="sm" className="h-7 gap-1 text-xs" onClick={() => setMergePair({ aId: c.aId, bId: c.bId })}>
                        <GitMerge className="h-3.5 w-3.5" /> {t('issues.merge')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 gap-1 text-xs text-muted-foreground"
                        title={t('issues.notDuplicate')}
                        onClick={() => void dismiss(c)}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </span>
                  </div>
                  {/* The two candidates side by side, with their distinguishing facts. */}
                  <div className="grid grid-cols-[1fr_auto_1fr] items-stretch divide-x divide-border/40">
                    <DupSide person={a} meta={ma} diff={diff} onSelect={() => selectPerson(a.id)} />
                    <div className="flex items-center justify-center px-1 text-muted-foreground/60">
                      <GitMerge className="h-4 w-4" />
                    </div>
                    <DupSide person={b} meta={mb} diff={diff} onSelect={() => selectPerson(b.id)} />
                  </div>
                </div>
              )
            })}
          </div>
        </ScrollArea>
      )}
      <MergeDialog pair={mergePair} onClose={() => setMergePair(null)} onMerged={onMerged} />
    </div>
  )
}

/** One side of a duplicate pair: the person + the facts that tell them apart
 *  (years, place, parents, spouse). Fields that DIFFER from the other candidate
 *  are highlighted, so a true vs. false match is obvious at a glance. */
function DupSide({
  person,
  meta,
  diff,
  onSelect
}: {
  person: Person
  meta: CandMeta
  diff: { span: boolean; place: boolean; parents: boolean; spouses: boolean }
  onSelect: () => void
}): JSX.Element {
  const line = (Icon: LucideIcon, value: string, hl: boolean): JSX.Element | null =>
    value ? (
      <span
        className={cn(
          'flex items-center gap-1.5 text-[11px]',
          hl ? 'font-medium text-amber-600 dark:text-amber-400' : 'text-muted-foreground'
        )}
      >
        <Icon className="h-3 w-3 shrink-0" />
        <span className="truncate">{value}</span>
      </span>
    ) : null
  return (
    <button onClick={onSelect} className="group flex min-w-0 flex-col gap-1 p-3 text-left transition-colors hover:bg-accent/40">
      <span className="flex items-center gap-2">
        <PersonAvatar personId={person.id} name={fullName(person)} sex={person.sex} className="h-8 w-8 shrink-0 text-[10px]" />
        <span className="truncate text-sm font-semibold group-hover:text-primary">{fullName(person)}</span>
      </span>
      {line(CalendarDays, meta.span, diff.span)}
      {line(MapPin, meta.place, diff.place)}
      {line(Users, meta.parents.join(', '), diff.parents)}
      {line(Heart, meta.spouses.join(', '), diff.spouses)}
    </button>
  )
}
