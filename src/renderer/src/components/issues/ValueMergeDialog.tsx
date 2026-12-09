import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ArrowRight, Check, Loader2, Pencil, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { useAppStore } from '@/store/useAppStore'
import { cn, fullName } from '@/lib/utils'
import { religionConceptOf, religionLabel } from '@shared/religionConcepts'
import type { ValueCount, ValueField, ValueKind, ValueMergeResult, ValueUsage } from '@shared/types'
import { KIND_ICON, fieldKey, quoteList } from './issuesShared'

/** How many people the preview lists before "+N more". */
const WHO_LIMIT = 60

/**
 * The people whose fields hold any of `values`, with the field each one sits
 * in ("Kovács Anna — birth place"). Loaded on mount; click opens the person.
 */
export function ValueUsageList({ kind, values }: { kind: ValueKind; values: string[] }): JSX.Element {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const selectPerson = useAppStore((s) => s.selectPerson)
  const [rows, setRows] = useState<ValueUsage[] | null>(null)
  const sig = values.join('\u0000')

  useEffect(() => {
    let off = false
    setRows(null)
    void window.api.values
      .usage(kind, sig ? sig.split('\u0000') : [])
      .then((r) => !off && setRows(r))
      .catch(() => !off && setRows([]))
    return () => {
      off = true
    }
  }, [kind, sig])

  const byPerson = useMemo(() => {
    const m = new Map<string, { value: string; field: ValueField }[]>()
    for (const r of rows ?? []) {
      const list = m.get(r.personId) ?? []
      if (!list.some((x) => x.field === r.field && x.value === r.value)) list.push({ value: r.value, field: r.field })
      m.set(r.personId, list)
    }
    return [...m]
  }, [rows])

  if (!rows)
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t('common.loading')}
      </div>
    )
  if (!byPerson.length) return <p className="py-2 text-xs text-muted-foreground">{t('issues.cleanup.whoNone')}</p>

  const shown = byPerson.slice(0, WHO_LIMIT)
  return (
    <div className="flex flex-wrap gap-1.5 py-1">
      {shown.map(([id, uses]) => {
        const p = peopleById.get(id)
        const name = p ? fullName(p) : '—'
        const fields = [...new Set(uses.map((u) => t(fieldKey(u.field))))].join(', ')
        return (
          <button
            key={id}
            onClick={() => selectPerson(id)}
            title={uses.map((u) => `${u.value} — ${t(fieldKey(u.field))}`).join('\n')}
            className="flex max-w-full items-center gap-1.5 rounded-lg border border-border/40 bg-background/60 px-2 py-0.5 text-xs transition-colors hover:border-primary/40 hover:bg-primary/10"
          >
            <PersonAvatar personId={id} name={name} sex={p?.sex} className="h-4 w-4 text-[8px]" />
            <span className="truncate font-medium">{name}</span>
            <span className="truncate text-[10px] text-muted-foreground">{fields}</span>
          </button>
        )
      })}
      {byPerson.length > shown.length && (
        <span className="self-center px-1 text-xs text-muted-foreground">
          {t('issues.cleanup.whoMore', { count: byPerson.length - shown.length })}
        </span>
      )}
    </div>
  )
}

/** Choice of the final spelling: one of the offered forms, or typed in. */
export function TargetPicker({
  options,
  dictionaryForm,
  value,
  onChange,
  custom,
  onCustomChange,
  customActive,
  onCustomActive
}: {
  options: ValueCount[]
  /** The dictionary's name (religion), offered first when no record uses it yet. */
  dictionaryForm: string | null
  value: string
  onChange: (v: string) => void
  custom: string
  onCustomChange: (v: string) => void
  customActive: boolean
  onCustomActive: (on: boolean) => void
}): JSX.Element {
  const { t } = useTranslation()
  const pill = (active: boolean): string =>
    cn(
      'flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs transition-colors',
      active
        ? 'border-primary bg-primary/10 font-semibold text-foreground ring-1 ring-primary/40'
        : 'border-border/50 text-muted-foreground hover:border-primary/40 hover:bg-accent hover:text-foreground'
    )
  const dot = (active: boolean): JSX.Element => (
    <span
      className={cn(
        'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border',
        active ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40'
      )}
    >
      {active && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
    </span>
  )
  const showDict = !!dictionaryForm && !options.some((o) => o.value === dictionaryForm)
  return (
    <div role="radiogroup" className="flex flex-wrap items-center gap-1.5">
      {showDict && (
        <button
          role="radio"
          aria-checked={!customActive && value === dictionaryForm}
          onClick={() => {
            onCustomActive(false)
            onChange(dictionaryForm)
          }}
          className={pill(!customActive && value === dictionaryForm)}
        >
          {dot(!customActive && value === dictionaryForm)}
          {dictionaryForm}
          <span className="rounded bg-primary/15 px-1 text-[10px] font-medium text-primary">{t('issues.cleanup.dictForm')}</span>
        </button>
      )}
      {options.map((o) => {
        const active = !customActive && value === o.value
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={active}
            onClick={() => {
              onCustomActive(false)
              onChange(o.value)
            }}
            className={pill(active)}
          >
            {dot(active)}
            <span className="max-w-[260px] truncate">{o.value}</span>
          </button>
        )
      })}
      <label className={cn(pill(customActive), 'cursor-text')}>
        <span
          role="radio"
          aria-checked={customActive}
          tabIndex={-1}
          onClick={() => onCustomActive(true)}
          className="flex items-center gap-1.5"
        >
          {dot(customActive)}
          <Pencil className="h-3 w-3" />
          {t('issues.cleanup.custom')}
        </span>
        <input
          value={custom}
          onFocus={() => onCustomActive(true)}
          onChange={(e) => {
            onCustomActive(true)
            onCustomChange(e.target.value)
          }}
          placeholder={t('issues.cleanup.customPlaceholder')}
          spellCheck={false}
          className="w-44 bg-transparent text-xs font-semibold text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground/60"
        />
      </label>
    </div>
  )
}

/**
 * Hand-picked unification from the "All values" list: the chosen spellings
 * become one final form everywhere (one value: rename everywhere). Shows what
 * changes and who is affected before anything is written.
 */
export function ValueMergeDialog({
  kind,
  values,
  allValues,
  onClose,
  onMerged
}: {
  kind: ValueKind
  /** The selected values; null = closed. */
  values: ValueCount[] | null
  /** Every value of the kind (to tell when the final form already exists). */
  allValues: ValueCount[]
  onClose: () => void
  onMerged: (res: ValueMergeResult, from: string[], to: string) => void
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const q = (v: string): string => t('issues.q', { v })
  const open = !!values
  const list = useMemo(() => [...(values ?? [])].sort((a, b) => b.count - a.count), [values])
  const rename = list.length === 1
  // The dictionary's name when every selected religion means the same denomination.
  const dictionaryForm = useMemo(() => {
    if (kind !== 'religion' || !list.length) return null
    const ids = new Set(list.map((v) => religionConceptOf(v.value)?.id ?? null))
    const [id] = [...ids]
    return ids.size === 1 && id ? religionLabel(id, i18n.language) : null
  }, [kind, list, i18n.language])

  const [target, setTarget] = useState('')
  const [custom, setCustom] = useState('')
  const [customActive, setCustomActive] = useState(false)
  const [busy, setBusy] = useState(false)
  const [showWho, setShowWho] = useState(false)

  // Fresh defaults whenever the dialog opens with a new selection.
  useEffect(() => {
    if (!values) return
    setShowWho(false)
    setBusy(false)
    if (rename) {
      setCustomActive(true)
      setCustom(list[0]?.value ?? '')
      setTarget('')
    } else {
      setCustomActive(false)
      setCustom('')
      setTarget(dictionaryForm ?? list[0]?.value ?? '')
    }
  }, [values, rename, list, dictionaryForm])

  const final = (customActive ? custom : target).trim()
  const sources = list.filter((v) => v.value !== final)
  const fields = sources.reduce((s, v) => s + v.count, 0)
  const existing = allValues.find((v) => v.value === final && !list.some((l) => l.value === final))
  const canApply = !!final && sources.length > 0 && !busy
  const Icon = KIND_ICON[kind]

  const apply = async (): Promise<void> => {
    if (!canApply) return
    setBusy(true)
    try {
      const from = sources.map((s) => s.value)
      const res = await window.api.values.merge(kind, from, final)
      onMerged(res, from, final)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Icon className="h-4 w-4 text-primary" />
            {rename ? t('issues.cleanup.dialogRenameTitle') : t('issues.cleanup.dialogMergeTitle')}
            <span className="text-sm font-normal text-muted-foreground">· {t(`issues.kind.${kind}`)}</span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <p className="text-xs text-muted-foreground">{t('issues.cleanup.dialogHint')}</p>

          <section className="space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              {rename ? t('issues.cleanup.dialogFromOne') : t('issues.cleanup.dialogFrom')}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {list.map((v) => (
                <span
                  key={v.value}
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-xs',
                    v.value === final ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-border/50 bg-secondary/40'
                  )}
                >
                  <span className={cn('max-w-[280px] truncate', v.value !== final && 'line-through decoration-1')}>{v.value}</span>
                  <span className="tabular-nums text-muted-foreground">{v.count}</span>
                  {v.value === final && <span className="text-[10px] text-emerald-600 dark:text-emerald-400">{t('issues.cleanup.keeps')}</span>}
                </span>
              ))}
            </div>
          </section>

          <section className="space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{t('issues.cleanup.target')}</p>
            <TargetPicker
              options={rename ? [] : list}
              dictionaryForm={dictionaryForm}
              value={target}
              onChange={setTarget}
              custom={custom}
              onCustomChange={setCustom}
              customActive={customActive}
              onCustomActive={setCustomActive}
            />
            {existing && (
              <p className="text-xs text-sky-600 dark:text-sky-400">{t('issues.cleanup.targetExists', { count: existing.count })}</p>
            )}
          </section>

          <section className="rounded-xl border border-primary/30 bg-primary/5 p-3">
            {final && sources.length ? (
              <p className="flex flex-wrap items-center gap-1.5 text-sm">
                <span className="text-muted-foreground">{quoteList(sources.map((s) => s.value), q)}</span>
                <ArrowRight className="h-3.5 w-3.5 text-primary" />
                <span className="font-semibold text-primary">{q(final)}</span>
                <span className="ml-auto rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">
                  {t('issues.cleanup.fields', { count: fields })}
                </span>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">{final ? t('issues.cleanup.nothingChanges') : t('issues.cleanup.needTarget')}</p>
            )}
            {sources.length > 0 && (
              <div className="mt-2">
                <button
                  onClick={() => setShowWho((v) => !v)}
                  className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <Users className="h-3.5 w-3.5" />
                  {t('issues.cleanup.whoTitle')}
                </button>
                {showWho && <ValueUsageList kind={kind} values={sources.map((s) => s.value)} />}
              </div>
            )}
          </section>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" className="gap-1.5" onClick={() => void apply()} disabled={!canApply}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {rename ? t('issues.cleanup.applyRename', { count: fields }) : t('issues.cleanup.apply', { count: fields })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
