import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { toast } from 'sonner'
import {
  ArrowDownAZ,
  ArrowDownWideNarrow,
  ArrowRight,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ListChecks,
  Loader2,
  PartyPopper,
  Pencil,
  RotateCcw,
  Search,
  ShieldCheck,
  SkipForward,
  Sparkles,
  TriangleAlert,
  Users,
  Wand2,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { cn } from '@/lib/utils'
import { norm } from '@shared/nameMatch'
import { religionConceptOf, religionLabel } from '@shared/religionConcepts'
import { valueKey } from '@shared/valueGrouping'
import type { ValueCount, ValueGroup, ValueKind, ValueMergeResult } from '@shared/types'
import { CountBadge, Empty, KIND_ICON, VALUE_KINDS, quoteList } from './issuesShared'
import { TargetPicker, ValueMergeDialog, ValueUsageList } from './ValueMergeDialog'

/** Rows the "All values" table renders at once (search narrows the rest). */
const MAX_ROWS = 300

type Handled = 'merged' | 'hidden' | 'skipped'

/**
 * The data-cleanup wizard. One field kind at a time (surnames, given names,
 * religion, occupation, places), in two modes:
 *
 *  - Suggestions: one group at a time, "do these mean the same?" — the user
 *    unticks what is different, picks the final spelling, sees who is
 *    affected, then unifies, skips, or says "not the same" (never asked again).
 *  - All values: every distinct value with its count; tick any to unify by
 *    hand, or rename one everywhere.
 *
 * Every unification is one undoable batch (toast + History).
 */
export function CleanupPanel({
  kind,
  onKindChange,
  counts,
  nonce,
  onChanged
}: {
  kind: ValueKind
  onKindChange: (k: ValueKind) => void
  counts: Record<ValueKind, number> | null
  /** Bumped by "Rescan" — reloads the lists. */
  nonce: number
  /** After any write: refresh the store, counts and history. */
  onChanged: () => Promise<void>
}): JSX.Element {
  const { t } = useTranslation()
  const [mode, setMode] = useState<'suggest' | 'all'>('suggest')

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Field picker */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border/40 px-4 py-2.5">
        {VALUE_KINDS.map((k) => {
          const Icon = KIND_ICON[k]
          const n = counts?.[k] ?? null
          return (
            <button
              key={k}
              onClick={() => onKindChange(k)}
              className={cn(
                'flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors',
                k === kind
                  ? 'border-primary/50 bg-primary/10 text-foreground'
                  : 'border-border/40 text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {t(`issues.kind.${k}`)}
              <CountBadge count={n} tone={n ? 'accent' : 'ok'} />
            </button>
          )
        })}
        <div className="ml-auto flex rounded-xl border border-border/50 p-0.5 text-xs">
          {(['suggest', 'all'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={cn(
                'flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition-colors',
                mode === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {m === 'suggest' ? <Wand2 className="h-3.5 w-3.5" /> : <ListChecks className="h-3.5 w-3.5" />}
              {t(m === 'suggest' ? 'issues.cleanup.modeSuggest' : 'issues.cleanup.modeAll')}
            </button>
          ))}
        </div>
      </div>
      <p className="border-b border-border/40 bg-secondary/20 px-4 py-2 text-xs text-muted-foreground">{t(`issues.kindHint.${kind}`)}</p>

      <div className="min-h-0 flex-1">
        {mode === 'suggest' ? (
          <SuggestMode key={kind} kind={kind} nonce={nonce} onChanged={onChanged} onShowAll={() => setMode('all')} />
        ) : (
          <AllValuesMode key={kind} kind={kind} nonce={nonce} onChanged={onChanged} />
        )}
      </div>
    </div>
  )
}

/** Toast after a unification, with a one-click undo. */
export function announceMerge(
  t: TFunction,
  res: ValueMergeResult,
  from: string[],
  to: string,
  onUndone: () => void | Promise<void>
): void {
  const q = (v: string): string => t('issues.q', { v })
  if (!res.changed) {
    toast.info(t('issues.cleanup.nothingChanged'))
    return
  }
  toast.success(t('issues.cleanup.mergedToast', { count: res.changed, target: to }), {
    description: `${quoteList(from, q)} → ${q(to)}`,
    duration: 10000,
    action: res.id
      ? {
          label: t('common.undo'),
          onClick: () => {
            const id = res.id!
            void window.api.values.undo(id).then(async (u) => {
              toast.success(t('issues.history.undoDone', { count: u.restored }), {
                description: u.skipped ? t('issues.history.undoSkipped', { count: u.skipped }) : undefined
              })
              await onUndone()
            })
          }
        }
      : undefined
  })
}

function SuggestMode({
  kind,
  nonce,
  onChanged,
  onShowAll
}: {
  kind: ValueKind
  nonce: number
  onChanged: () => Promise<void>
  onShowAll: () => void
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const q = (v: string): string => t('issues.q', { v })
  const [groups, setGroups] = useState<ValueGroup[] | null>(null)
  const [handled, setHandled] = useState<Map<string, Handled>>(new Map())
  const [busy, setBusy] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)

  const load = useCallback(async () => {
    try {
      setGroups(await window.api.values.suggestions(kind, i18n.language))
    } catch {
      setGroups([])
    }
  }, [kind, i18n.language])
  useEffect(() => {
    void load()
  }, [load, nonce])

  const mark = (key: string, how: Handled | null): void =>
    setHandled((m) => {
      const n = new Map(m)
      if (how) n.set(key, how)
      else n.delete(key)
      return n
    })

  const queue = useMemo(() => (groups ?? []).filter((g) => !handled.has(g.key)), [groups, handled])
  const current = queue[0] ?? null
  const counts = useMemo(() => {
    const c = { merged: 0, hidden: 0, skipped: 0 }
    for (const h of handled.values()) c[h]++
    return c
  }, [handled])
  const position = handled.size + 1
  const total = handled.size + queue.length
  const sure = useMemo(() => queue.filter((g) => g.confidence === 'same'), [queue])

  const afterWrite = async (): Promise<void> => {
    await load()
    await onChanged()
  }

  const merge = async (g: ValueGroup, from: string[], to: string): Promise<void> => {
    setBusy(true)
    try {
      const res = await window.api.values.merge(kind, from, to)
      // Marked even after a partial unification: the spellings the user
      // left out are a different value, not the next question.
      mark(g.key, 'merged')
      announceMerge(t, res, from, to, async () => {
        mark(g.key, null)
        await afterWrite()
      })
      await afterWrite()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const dismiss = async (g: ValueGroup): Promise<void> => {
    setBusy(true)
    try {
      await window.api.values.dismiss(kind, g.key)
      mark(g.key, 'hidden')
      toast.success(t('issues.groupHidden'))
      await afterWrite()
    } finally {
      setBusy(false)
    }
  }

  /** Every "only case / spacing differs" group to its suggested spelling, each
   *  as its own batch (undoable one by one from the History). */
  const applyAllSure = async (): Promise<void> => {
    const batch = [...sure]
    setBusy(true)
    const progress = toast.loading(t('issues.cleanup.applyAllSureRunning', { count: batch.length }))
    let groupsDone = 0
    let fields = 0
    try {
      for (const g of batch) {
        const from = g.variants.map((v) => v.value).filter((v) => v !== g.suggested)
        const res = await window.api.values.merge(kind, from, g.suggested)
        mark(g.key, 'merged')
        groupsDone++
        fields += res.changed
      }
      toast.success(t('issues.cleanup.applyAllSureDone', { count: groupsDone }), {
        id: progress,
        description: `${t('issues.cleanup.fields', { count: fields })} · ${t('issues.cleanup.applyAllSureUndo')}`
      })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e), { id: progress })
    } finally {
      setBusy(false)
      await afterWrite()
    }
  }

  if (!groups)
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> {t('common.loading')}
      </div>
    )

  if (!groups.length && handled.size === 0)
    return (
      <Empty
        icon={<CheckCircle2 className="h-10 w-10 text-emerald-500" />}
        title={t('issues.cleanup.noneTitle')}
        text={t('issues.cleanup.noneBody')}
      />
    )

  if (!current)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <PartyPopper className="h-10 w-10 text-primary" />
        <p className="text-base font-semibold">{t('issues.cleanup.doneTitle')}</p>
        <p className="text-sm text-muted-foreground">
          {t('issues.cleanup.doneMerged', { count: counts.merged })} · {t('issues.cleanup.doneHidden', { count: counts.hidden })}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {counts.skipped > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() =>
                setHandled((m) => new Map([...m].filter(([, h]) => h !== 'skipped')))
              }
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t('issues.cleanup.reviewSkipped', { count: counts.skipped })}
            </Button>
          )}
          <Button size="sm" variant="outline" className="gap-1.5" onClick={onShowAll}>
            <ListChecks className="h-3.5 w-3.5" />
            {t('issues.cleanup.modeAll')}
          </Button>
        </div>
      </div>
    )

  return (
    <ScrollArea className="h-full">
      <div className="mx-auto max-w-3xl space-y-3 p-4">
        {/* Progress */}
        <div className="flex items-center gap-3">
          <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
            {t('issues.cleanup.step', { n: position, total })}
          </span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${Math.round(((position - 1) / Math.max(total, 1)) * 100)}%` }}
            />
          </div>
          {sure.length >= 2 && (
            <Button size="sm" variant="outline" className="h-7 shrink-0 gap-1.5 text-xs" disabled={busy} onClick={() => setBulkOpen(true)}>
              <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
              {t('issues.cleanup.applyAllSure', { count: sure.length })}
            </Button>
          )}
        </div>

        <GroupStep
          key={current.key}
          group={current}
          kind={kind}
          busy={busy}
          onMerge={(from, to) => void merge(current, from, to)}
          onSkip={() => mark(current.key, 'skipped')}
          onDismiss={() => void dismiss(current)}
        />

        {queue.length > 1 && (
          <div className="rounded-xl border border-border/40 bg-secondary/20 p-2.5">
            <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              {t('issues.cleanup.upNext', { count: queue.length - 1 })}
            </p>
            <div className="flex flex-wrap gap-1">
              {queue.slice(1, 13).map((g) => (
                <span
                  key={g.key}
                  className="max-w-[240px] truncate rounded-lg border border-border/40 bg-background/50 px-1.5 py-0.5 text-[11px] text-muted-foreground"
                  title={g.variants.map((v) => v.value).join(' · ')}
                >
                  {g.variants.map((v) => v.value).slice(0, 3).join(' · ')}
                </span>
              ))}
              {queue.length > 13 && <span className="px-1 text-[11px] text-muted-foreground">+{queue.length - 13}</span>}
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={bulkOpen}
        onOpenChange={(o) => !o && setBulkOpen(false)}
        title={t('issues.cleanup.applyAllSureTitle')}
        confirmLabel={t('issues.cleanup.applyAllSure', { count: sure.length })}
        destructive={false}
        onConfirm={() => void applyAllSure()}
      >
        <p>{t('issues.cleanup.applyAllSureBody')}</p>
        <div className="mt-2 max-h-56 space-y-1 overflow-y-auto rounded-xl border border-border/40 bg-secondary/30 p-2 text-xs text-foreground">
          {sure.map((g) => (
            <p key={g.key} className="truncate">
              <span className="text-muted-foreground">
                {quoteList(
                  g.variants.map((v) => v.value).filter((v) => v !== g.suggested),
                  q
                )}
              </span>{' '}
              → <span className="font-semibold">{q(g.suggested)}</span>
            </p>
          ))}
        </div>
      </ConfirmDialog>
    </ScrollArea>
  )
}

/** One suggestion: which spellings change, to what, and who is affected. */
function GroupStep({
  group,
  kind,
  busy,
  onMerge,
  onSkip,
  onDismiss
}: {
  group: ValueGroup
  kind: ValueKind
  busy: boolean
  onMerge: (from: string[], to: string) => void
  onSkip: () => void
  onDismiss: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const q = (v: string): string => t('issues.q', { v })
  const [target, setTarget] = useState(group.suggested)
  const [custom, setCustom] = useState('')
  const [customActive, setCustomActive] = useState(false)
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [showWho, setShowWho] = useState(false)

  const final = (customActive ? custom : target).trim()
  const sources = group.variants.filter((v) => v.value !== final && !excluded.has(v.value))
  const fields = sources.reduce((s, v) => s + v.count, 0)
  const canApply = !!final && sources.length > 0 && !busy
  const sure = group.confidence === 'same'
  // In a typo group, the spellings that only joined through the one-letter link.
  const typoBase = group.reason === 'typo' ? valueKey(kind, group.suggested) : null

  const toggle = (v: string): void =>
    setExcluded((s) => {
      const n = new Set(s)
      if (n.has(v)) n.delete(v)
      else n.add(v)
      return n
    })

  return (
    <div className="overflow-hidden rounded-2xl border border-border/50 bg-secondary/30 shadow-sm">
      {/* Question + why */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border/40 bg-secondary/40 px-4 py-3">
        <p className="text-base font-semibold">{t('issues.cleanup.question')}</p>
        <span
          className={cn(
            'ml-auto flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
            sure
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
              : group.reason === 'typo'
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                : 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
          )}
        >
          {sure ? <ShieldCheck className="h-3.5 w-3.5" /> : <TriangleAlert className="h-3.5 w-3.5" />}
          {t(sure ? 'issues.cleanup.sure' : 'issues.cleanup.check')}
        </span>
        <span className="w-full text-xs text-muted-foreground">{t(`issues.cleanup.reason.${group.reason}`)}</span>
      </div>

      <div className="space-y-4 p-4">
        {/* 1. Which spellings change */}
        <section className="space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{t('issues.cleanup.variants')}</p>
          <div className="divide-y divide-border/30 overflow-hidden rounded-xl border border-border/40 bg-background/40">
            {group.variants.map((v) => {
              const keeps = v.value === final
              const off = excluded.has(v.value)
              const concept = kind === 'religion' ? religionConceptOf(v.value) : null
              const typo = !!concept?.typo || (typoBase !== null && valueKey(kind, v.value) !== typoBase)
              return (
                <label
                  key={v.value}
                  className={cn(
                    'flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm transition-colors',
                    keeps ? 'cursor-default bg-emerald-500/5' : off ? 'opacity-60 hover:bg-accent/40' : 'hover:bg-accent/40'
                  )}
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[hsl(var(--primary))]"
                    checked={keeps || !off}
                    disabled={keeps}
                    onChange={() => toggle(v.value)}
                  />
                  <span className={cn('min-w-0 flex-1 truncate font-medium', !keeps && !off && 'line-through decoration-primary/60 decoration-1')}>
                    {v.value}
                  </span>
                  {typo && (
                    <span className="shrink-0 rounded bg-amber-500/15 px-1 text-[10px] text-amber-700 dark:text-amber-400">
                      {t('issues.cleanup.typoMark')}
                    </span>
                  )}
                  {keeps ? (
                    <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                      {t('issues.cleanup.keeps')}
                    </span>
                  ) : off ? (
                    <span className="shrink-0 text-[10px] text-muted-foreground">{t('issues.cleanup.leftAlone')}</span>
                  ) : (
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-primary" />
                  )}
                  <span className="w-20 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                    {t('issues.cleanup.fields', { count: v.count })}
                  </span>
                </label>
              )
            })}
          </div>
        </section>

        {/* 2. Final spelling */}
        <section className="space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{t('issues.cleanup.target')}</p>
          <TargetPicker
            options={group.variants}
            dictionaryForm={group.conceptLabel}
            value={target}
            onChange={setTarget}
            custom={custom}
            onCustomChange={setCustom}
            customActive={customActive}
            onCustomActive={setCustomActive}
          />
        </section>

        {/* Preview */}
        <section className="rounded-xl border border-primary/30 bg-primary/5 p-3">
          {canApply || (final && sources.length) ? (
            <p className="flex flex-wrap items-center gap-1.5 text-sm">
              <span className="text-muted-foreground">{quoteList(sources.map((s) => s.value), q)}</span>
              <ArrowRight className="h-3.5 w-3.5 text-primary" />
              <span className="font-semibold text-primary">{q(final)}</span>
              <span className="ml-auto rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">
                {t('issues.cleanup.fields', { count: fields })}
              </span>
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">{final ? t('issues.cleanup.nothingSelected') : t('issues.cleanup.needTarget')}</p>
          )}
          {sources.length > 0 && (
            <div className="mt-2">
              <button
                onClick={() => setShowWho((v) => !v)}
                className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                <Users className="h-3.5 w-3.5" />
                {t('issues.cleanup.whoTitle')}
                <ChevronDown className={cn('h-3 w-3 transition-transform', showWho && 'rotate-180')} />
              </button>
              {showWho && <ValueUsageList kind={kind} values={sources.map((s) => s.value)} />}
            </div>
          )}
        </section>

        {/* Decision */}
        <div className="flex flex-wrap items-center gap-2">
          <Button className="gap-1.5" disabled={!canApply} onClick={() => onMerge(sources.map((s) => s.value), final)}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {t('issues.cleanup.apply', { count: fields })}
          </Button>
          <Button variant="outline" className="gap-1.5" disabled={busy} onClick={onSkip}>
            <SkipForward className="h-4 w-4" />
            {t('issues.cleanup.skip')}
          </Button>
          <Button
            variant="ghost"
            className="ml-auto gap-1.5 text-muted-foreground hover:text-destructive"
            disabled={busy}
            onClick={onDismiss}
            title={t('issues.cleanup.notSameHint')}
          >
            <Ban className="h-4 w-4" />
            {t('issues.cleanup.notSame')}
          </Button>
        </div>
      </div>
    </div>
  )
}

function AllValuesMode({
  kind,
  nonce,
  onChanged
}: {
  kind: ValueKind
  nonce: number
  onChanged: () => Promise<void>
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const [values, setValues] = useState<ValueCount[] | null>(null)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'count' | 'alpha'>('count')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [dialog, setDialog] = useState<ValueCount[] | null>(null)

  const load = useCallback(async () => {
    try {
      setValues(await window.api.values.list(kind))
    } catch {
      setValues([])
    }
  }, [kind])
  useEffect(() => {
    void load()
  }, [load, nonce])

  const filtered = useMemo(() => {
    const needle = norm(query)
    const raw = query.trim().toLowerCase()
    const list = (values ?? []).filter(
      (v) => !raw || v.value.toLowerCase().includes(raw) || (needle && norm(v.value).includes(needle))
    )
    return sort === 'alpha' ? [...list].sort((a, b) => a.value.localeCompare(b.value, i18n.language)) : list
  }, [values, query, sort, i18n.language])
  const shown = filtered.slice(0, MAX_ROWS)
  const byValue = useMemo(() => new Map((values ?? []).map((v) => [v.value, v])), [values])
  const selection = [...selected].map((v) => byValue.get(v)).filter((v): v is ValueCount => !!v)
  const selFields = selection.reduce((s, v) => s + v.count, 0)

  const toggle = (v: string): void =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(v)) n.delete(v)
      else n.add(v)
      return n
    })

  const onMerged = async (res: ValueMergeResult, from: string[], to: string): Promise<void> => {
    setDialog(null)
    setSelected(new Set())
    announceMerge(t, res, from, to, async () => {
      await load()
      await onChanged()
    })
    await load()
    await onChanged()
  }

  if (!values)
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> {t('common.loading')}
      </div>
    )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border/40 px-4 py-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('issues.cleanup.searchValues')}
            spellCheck={false}
            className="h-8 w-full rounded-lg border border-border/50 bg-background pl-8 pr-7 text-xs outline-none focus:border-primary"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label={t('common.close')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="flex rounded-lg border border-border/50 p-0.5 text-xs">
          <button
            onClick={() => setSort('count')}
            title={t('issues.cleanup.sortCount')}
            className={cn('flex items-center gap-1 rounded-md px-2 py-1', sort === 'count' ? 'bg-secondary text-foreground' : 'text-muted-foreground')}
          >
            <ArrowDownWideNarrow className="h-3.5 w-3.5" /> {t('issues.cleanup.sortCount')}
          </button>
          <button
            onClick={() => setSort('alpha')}
            title={t('issues.cleanup.sortAlpha')}
            className={cn('flex items-center gap-1 rounded-md px-2 py-1', sort === 'alpha' ? 'bg-secondary text-foreground' : 'text-muted-foreground')}
          >
            <ArrowDownAZ className="h-3.5 w-3.5" /> {t('issues.cleanup.sortAlpha')}
          </button>
        </div>
        <span className="text-xs tabular-nums text-muted-foreground">{t('issues.cleanup.valuesCount', { count: filtered.length })}</span>
      </div>

      {values.length === 0 ? (
        <Empty icon={<ListChecks className="h-10 w-10 text-muted-foreground/50" />} text={t('issues.cleanup.noValues')} />
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <div className="p-4 pb-20">
            <div className="divide-y divide-border/30 overflow-hidden rounded-xl border border-border/40 bg-secondary/20">
              {shown.map((v) => {
                const on = selected.has(v.value)
                const concept = kind === 'religion' ? religionConceptOf(v.value) : null
                const label = concept ? religionLabel(concept.id, i18n.language) : null
                return (
                  <div
                    key={v.value}
                    className={cn('group flex items-center gap-2.5 px-3 py-1.5 text-sm transition-colors', on ? 'bg-primary/10' : 'hover:bg-accent/40')}
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
                      checked={on}
                      onChange={() => toggle(v.value)}
                      aria-label={v.value}
                    />
                    <button onClick={() => toggle(v.value)} className="min-w-0 flex-1 truncate text-left">
                      {v.value}
                    </button>
                    {label && label !== v.value && (
                      <span className="hidden shrink-0 truncate text-[11px] text-muted-foreground sm:inline">≈ {label}</span>
                    )}
                    <button
                      onClick={() => setDialog([v])}
                      title={t('issues.cleanup.renameOne')}
                      className="shrink-0 rounded-md p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground focus:opacity-100 group-hover:opacity-100"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{v.count}</span>
                  </div>
                )
              })}
            </div>
            {filtered.length > shown.length && (
              <p className="mt-2 text-center text-xs text-muted-foreground">
                {t('issues.cleanup.tooMany', { shown: shown.length, total: filtered.length })}
              </p>
            )}
          </div>
        </ScrollArea>
      )}

      {/* Selection bar */}
      {selection.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-primary/30 bg-primary/5 px-4 py-2.5">
          <span className="text-xs font-medium">
            {t('issues.cleanup.selected', { count: selection.length })} · {t('issues.cleanup.fields', { count: selFields })}
          </span>
          <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={() => setSelected(new Set())}>
            <X className="h-3.5 w-3.5" /> {t('issues.cleanup.clearSelection')}
          </Button>
          <Button size="sm" className="ml-auto h-8 gap-1.5" onClick={() => setDialog(selection)}>
            {selection.length === 1 ? <Pencil className="h-3.5 w-3.5" /> : <Wand2 className="h-3.5 w-3.5" />}
            {selection.length === 1 ? t('issues.cleanup.renameOne') : t('issues.cleanup.mergeSelected')}
          </Button>
        </div>
      )}

      <ValueMergeDialog
        kind={kind}
        values={dialog}
        allValues={values}
        onClose={() => setDialog(null)}
        onMerged={(res, from, to) => void onMerged(res, from, to)}
      />
    </div>
  )
}
