import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { AlertTriangle, ArrowLeftRight, ArrowRight, Bird, CheckCircle2, ChevronRight, EyeOff, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { cn, fullName } from '@/lib/utils'
import { normalizeDate } from '@/lib/dates'
import { useDatePlaceholder } from '@/hooks/useDateFormat'
import { useAppStore } from '@/store/useAppStore'
import { norm } from '@shared/nameMatch'
import type { PersonInput, SanityFix, SanityIssue, SanitySeverity } from '@shared/types'
import { CountBadge, Empty } from './issuesShared'

/** A rule group with at most this many entries starts expanded. */
const AUTO_OPEN = 8

const SEV_ORDER: Record<SanitySeverity, number> = { high: 0, medium: 1, low: 2 }
const SEV_TEXT: Record<SanitySeverity, string> = {
  high: 'text-destructive',
  medium: 'text-amber-500',
  low: 'text-sky-500'
}
const SEV_BORDER: Record<SanitySeverity, string> = {
  high: 'border-destructive/40',
  medium: 'border-amber-500/30',
  low: 'border-sky-500/25'
}

/** Modal for the "mark deceased" quick-fix — confirms and optionally adds a death date. */
function MarkDeceasedDialog({
  fix,
  onClose,
  onApplied
}: {
  fix: Extract<SanityFix, { kind: 'markDeceased' }> | null
  onClose: () => void
  onApplied: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const datePlaceholder = useDatePlaceholder()
  const [date, setDate] = useState('')
  const [busy, setBusy] = useState(false)

  // Reset the date field whenever a different person is targeted.
  useEffect(() => setDate(''), [fix])

  const apply = async (): Promise<void> => {
    if (!fix) return
    setBusy(true)
    const n = normalizeDate(date)
    const patch: PersonInput = { deceased: true }
    if (n) patch.deathDate = n
    await window.api.people.update(fix.personId, patch)
    setBusy(false)
    onApplied()
    onClose()
  }

  return (
    <Dialog open={!!fix} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bird className="h-4 w-4 text-primary" />
            {t('issues.fix.markDeceasedTitle')}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="text-muted-foreground">{t('issues.fix.markDeceasedBody', { name: fix?.personName ?? '' })}</p>
          <div className="space-y-1">
            <Label>{t('issues.fix.deathDateOptional')}</Label>
            <Input value={date} onChange={(e) => setDate(e.target.value)} placeholder={datePlaceholder} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" className="gap-1.5" onClick={apply} disabled={busy}>
            <Bird className="h-4 w-4" />
            {t('issues.fix.markDeceasedConfirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Logical / biological contradictions from the sanity scan: filter by
 * severity, search by name or detail, grouped by rule (collapsible), with the
 * quick fixes and "false alarm" per entry.
 */
export function AnomaliesPanel({
  issues,
  onRescan,
  onDataChanged
}: {
  issues: SanityIssue[]
  /** Re-run the scan (after a dismissal). */
  onRescan: () => Promise<void>
  /** After a fix that changed the tree: refresh the store, then rescan. */
  onDataChanged: () => Promise<void>
}): JSX.Element {
  const { t } = useTranslation()
  const selectPerson = useAppStore((s) => s.selectPerson)
  const peopleById = useAppStore((s) => s.peopleById)
  const [sev, setSev] = useState<SanitySeverity | 'all'>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [fixTarget, setFixTarget] = useState<Extract<SanityFix, { kind: 'markDeceased' }> | null>(null)
  const [dismissTarget, setDismissTarget] = useState<SanityIssue | null>(null)

  const sevCounts = useMemo(() => {
    const c: Record<SanitySeverity, number> = { high: 0, medium: 0, low: 0 }
    for (const i of issues) c[i.severity]++
    return c
  }, [issues])

  const nameOf = useCallback(
    (p: { id: string; name: string }): string => {
      const live = peopleById.get(p.id)
      return live ? fullName(live) : p.name
    },
    [peopleById]
  )

  const groups = useMemo(() => {
    const needle = norm(query)
    const raw = query.trim().toLowerCase()
    const match = (i: SanityIssue): boolean => {
      if (!raw) return true
      const hay = [t(`issues.rules.${i.rule}`), i.detail, ...i.people.map(nameOf)].join(' ')
      return hay.toLowerCase().includes(raw) || (!!needle && norm(hay).includes(needle))
    }
    const m = new Map<string, SanityIssue[]>()
    for (const i of issues) {
      if (sev !== 'all' && i.severity !== sev) continue
      if (!match(i)) continue
      const list = m.get(i.rule) ?? []
      list.push(i)
      m.set(i.rule, list)
    }
    return [...m]
      .map(([rule, list]) => ({
        rule,
        list,
        worst: list.reduce<SanitySeverity>((w, i) => (SEV_ORDER[i.severity] < SEV_ORDER[w] ? i.severity : w), 'low')
      }))
      .sort((a, b) => SEV_ORDER[a.worst] - SEV_ORDER[b.worst] || b.list.length - a.list.length)
  }, [issues, sev, query, nameOf, t])

  const isOpen = (rule: string, n: number): boolean => open[rule] ?? (n <= AUTO_OPEN || groups.length === 1)

  /** One-click structural fixes (no dialog): swap the two parents, or move a
   *  lone parent into the slot matching their sex. */
  const applyStructuralFix = async (fix: SanityFix): Promise<void> => {
    if (fix.kind === 'swapParents') {
      await window.api.families.update(fix.familyId, { husbandId: fix.wifeId, wifeId: fix.husbandId })
      toast.success(t('issues.fix.swapDone'))
    } else if (fix.kind === 'moveParentSlot') {
      await window.api.families.update(
        fix.familyId,
        fix.to === 'wife' ? { husbandId: null, wifeId: fix.personId } : { wifeId: null, husbandId: fix.personId }
      )
      toast.success(t('issues.fix.moveDone'))
    } else {
      return
    }
    await onDataChanged()
  }

  if (issues.length === 0)
    return <Empty icon={<CheckCircle2 className="h-10 w-10 text-emerald-500" />} text={t('issues.clean')} />

  const chip = (key: SanitySeverity | 'all', label: string, count: number): JSX.Element => (
    <button
      key={key}
      onClick={() => setSev(key)}
      className={cn(
        'flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors',
        sev === key ? 'border-primary/50 bg-primary/10 text-foreground' : 'border-border/40 text-muted-foreground hover:bg-accent'
      )}
    >
      {key !== 'all' && <span className={cn('h-2 w-2 rounded-full bg-current', SEV_TEXT[key])} />}
      {label}
      <CountBadge
        count={count}
        tone={key === 'high' && count ? 'danger' : key === 'medium' && count ? 'warn' : 'ok'}
      />
    </button>
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border/40 px-4 py-2.5">
        {chip('all', t('issues.sev.all'), issues.length)}
        {chip('high', t('issues.sev.high'), sevCounts.high)}
        {chip('medium', t('issues.sev.medium'), sevCounts.medium)}
        {chip('low', t('issues.sev.low'), sevCounts.low)}
        <div className="relative ml-auto min-w-[180px] flex-1 sm:max-w-xs">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('issues.anomalies.search')}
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
      </div>

      {groups.length === 0 ? (
        <Empty icon={<Search className="h-10 w-10 text-muted-foreground/50" />} text={t('issues.anomalies.noMatch')} />
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-2 p-4">
            {groups.map(({ rule, list, worst }) => {
              const expanded = isOpen(rule, list.length)
              return (
                <section key={rule} className="overflow-hidden rounded-xl border border-border/40 bg-secondary/20">
                  <button
                    onClick={() => setOpen((o) => ({ ...o, [rule]: !expanded }))}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-accent/40"
                  >
                    <ChevronRight className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-90')} />
                    <AlertTriangle className={cn('h-4 w-4 shrink-0', SEV_TEXT[worst])} />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{t(`issues.rules.${rule}`, { defaultValue: rule })}</span>
                    <CountBadge count={list.length} tone={worst === 'high' ? 'danger' : worst === 'medium' ? 'warn' : 'ok'} />
                  </button>
                  {expanded && (
                    <div className="space-y-1.5 border-t border-border/30 p-2">
                      {list.map((issue) => (
                        <div key={issue.id} className={cn('rounded-lg border bg-background/50 p-2.5', SEV_BORDER[issue.severity])}>
                          <p className="text-xs text-muted-foreground">{issue.detail}</p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {issue.people.map((p) => (
                              <button
                                key={p.id}
                                onClick={() => selectPerson(p.id)}
                                className="flex items-center gap-1.5 rounded-lg bg-secondary/50 px-2 py-0.5 text-xs font-medium hover:bg-primary/15 hover:text-primary"
                              >
                                <PersonAvatar
                                  personId={p.id}
                                  name={nameOf(p)}
                                  sex={peopleById.get(p.id)?.sex}
                                  className="h-4 w-4 text-[8px]"
                                />
                                {nameOf(p)}
                              </button>
                            ))}
                            {issue.fixes?.map((fix, fi) => (
                              <button
                                key={`${fix.kind}:${fi}`}
                                onClick={() => (fix.kind === 'markDeceased' ? setFixTarget(fix) : void applyStructuralFix(fix))}
                                className="flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary hover:bg-primary/20"
                              >
                                {fix.kind === 'swapParents' ? (
                                  <ArrowLeftRight className="h-3 w-3" />
                                ) : fix.kind === 'moveParentSlot' ? (
                                  <ArrowRight className="h-3 w-3" />
                                ) : (
                                  <Bird className="h-3 w-3" />
                                )}
                                {t(`issues.fix.${fix.kind}`)}
                              </button>
                            ))}
                            <button
                              onClick={() => setDismissTarget(issue)}
                              title={t('issues.dismissHint')}
                              className="ml-auto flex items-center gap-1 rounded-lg border border-border/40 px-2 py-0.5 text-xs font-medium text-muted-foreground hover:border-destructive/40 hover:text-destructive"
                            >
                              <EyeOff className="h-3 w-3" />
                              {t('issues.dismiss')}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        </ScrollArea>
      )}

      <MarkDeceasedDialog fix={fixTarget} onClose={() => setFixTarget(null)} onApplied={() => void onDataChanged()} />

      <ConfirmDialog
        open={!!dismissTarget}
        onOpenChange={(o) => !o && setDismissTarget(null)}
        title={t('issues.dismissTitle')}
        confirmLabel={t('issues.dismissConfirm')}
        onConfirm={async () => {
          const key = dismissTarget?.key
          setDismissTarget(null)
          if (key) {
            await window.api.sanity.dismiss(key)
            await onRescan()
            // Every open profile and side panel keeps its own copy of the scan,
            // loaded once when the person was opened. Without this they keep
            // showing an anomaly the user has just silenced — and because
            // profile tabs stay mounted in the background, even navigating back
            // to them would not refresh it.
            window.dispatchEvent(new Event('sanity-changed'))
          }
        }}
      >
        <p>{t('issues.dismissBody')}</p>
        {dismissTarget && (
          <p className="mt-2 rounded-xl border border-border/40 bg-secondary/30 p-2 text-xs text-foreground">
            {t(`issues.rules.${dismissTarget.rule}`)} — {dismissTarget.detail}
          </p>
        )}
      </ConfirmDialog>
    </div>
  )
}
