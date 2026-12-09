import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  EyeOff,
  History,
  LayoutDashboard,
  RefreshCw,
  ShieldAlert,
  Users2,
  Wand2,
  type LucideIcon
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import type { DuplicateCandidate, HiddenIssues, SanityIssue, ValueKind, ValueMergeRecord } from '@shared/types'
import { AnomaliesPanel } from './AnomaliesPanel'
import { CleanupPanel } from './CleanupPanel'
import { DuplicatesPanel } from './DuplicatesPanel'
import { HiddenPanel } from './HiddenPanel'
import { HistoryPanel } from './HistoryPanel'
import { CountBadge, KIND_ICON, VALUE_KINDS, type Tone } from './issuesShared'

type Section = 'overview' | 'anomalies' | 'duplicates' | 'cleanup' | 'history' | 'hidden'

/**
 * Data issues: one place for everything that makes the tree less trustworthy,
 * organised by what the user does about it.
 *
 *  - Overview: what was found, where to start.
 *  - Contradictions: logical / biological anomalies, with quick fixes.
 *  - Duplicates: people recorded twice, merged side by side.
 *  - Cleanup: a step-by-step wizard that unifies spellings and languages of
 *    names, religions, occupations and places ("r.k." = "Roman Catholic").
 *  - History: every unification, undoable.
 *  - Hidden: what the user silenced, restorable.
 */
export function IssuesView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const people = useAppStore((s) => s.people)
  const families = useAppStore((s) => s.families)
  const refreshAll = useAppStore((s) => s.refreshAll)

  const [section, setSection] = useState<Section>('overview')
  const [kind, setKind] = useState<ValueKind>('surname')
  const [nonce, setNonce] = useState(0)

  const [issues, setIssues] = useState<SanityIssue[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [dups, setDups] = useState<DuplicateCandidate[] | null>(null)
  const [dupLoading, setDupLoading] = useState(false)
  const [summary, setSummary] = useState<Record<ValueKind, number> | null>(null)
  const [history, setHistory] = useState<ValueMergeRecord[] | null>(null)
  const [hidden, setHidden] = useState<HiddenIssues | null>(null)

  const scan = useCallback(async () => {
    setLoading(true)
    try {
      setIssues(await window.api.sanity.check())
    } finally {
      setLoading(false)
    }
  }, [])
  const scanDups = useCallback(async () => {
    setDupLoading(true)
    try {
      setDups(await window.api.duplicates.scan())
    } finally {
      setDupLoading(false)
    }
  }, [])
  const loadSummary = useCallback(async () => {
    try {
      setSummary(await window.api.values.summary(i18n.language))
    } catch {
      setSummary(null)
    }
  }, [i18n.language])
  const loadHistory = useCallback(async () => {
    try {
      setHistory(await window.api.values.history())
    } catch {
      setHistory([])
    }
  }, [])
  const loadHidden = useCallback(async () => {
    try {
      setHidden(await window.api.sanity.hidden())
    } catch {
      setHidden(null)
    }
  }, [])

  // Every scan follows the tree: an edit anywhere re-runs them.
  useEffect(() => {
    void scan()
    void scanDups()
    void loadSummary()
    void loadHistory()
    void loadHidden()
  }, [scan, scanDups, loadSummary, loadHistory, loadHidden, people, families])

  const rescanAll = (): void => {
    setNonce((n) => n + 1)
    void scan()
    void scanDups()
    void loadSummary()
    void loadHistory()
    void loadHidden()
  }

  /** After a fix or merge that changed the tree. */
  const dataChanged = useCallback(async () => {
    await refreshAll()
    await Promise.all([scan(), loadSummary(), loadHistory()])
    window.dispatchEvent(new Event('sanity-changed'))
  }, [refreshAll, scan, loadSummary, loadHistory])

  /** After a unification (or its undo): store, counts, history, hidden. */
  const valuesChanged = useCallback(async () => {
    await refreshAll()
    await Promise.all([loadSummary(), loadHistory(), loadHidden()])
    // The sidebar badge counts name-variant groups too.
    window.dispatchEvent(new Event('sanity-changed'))
  }, [refreshAll, loadSummary, loadHistory, loadHidden])

  const restoreHidden = async (k: 'anomaly' | 'nameGroup' | 'merge', key: string): Promise<void> => {
    await window.api.sanity.restore(k, key)
    await loadHidden()
    if (k === 'anomaly') await scan()
    else if (k === 'merge') await scanDups()
    else {
      setNonce((n) => n + 1)
      await loadSummary()
    }
    window.dispatchEvent(new Event('sanity-changed'))
    toast.success(t('issues.restored'))
  }

  const sev = useMemo(() => {
    const c = { high: 0, medium: 0, low: 0 }
    for (const i of issues ?? []) c[i.severity]++
    return c
  }, [issues])
  const issueTone: Tone = sev.high ? 'danger' : sev.medium ? 'warn' : 'ok'
  const cleanupTotal = summary ? VALUE_KINDS.reduce((s, k) => s + summary[k], 0) : null
  const hiddenTotal = hidden ? hidden.anomalies.length + hidden.nameGroups.length + hidden.merges.length : null
  const historyOpen = history ? history.filter((h) => !h.undone).length : null

  const openCleanup = (k?: ValueKind): void => {
    if (k) setKind(k)
    else if (summary) setKind(VALUE_KINDS.find((x) => summary[x] > 0) ?? kind)
    setSection('cleanup')
  }

  const nav: { id: Section; icon: LucideIcon; label: string; count: number | null; tone: Tone }[] = [
    { id: 'overview', icon: LayoutDashboard, label: t('issues.nav.overview'), count: null, tone: 'ok' },
    { id: 'anomalies', icon: AlertTriangle, label: t('issues.nav.anomalies'), count: issues?.length ?? null, tone: issueTone },
    { id: 'duplicates', icon: Users2, label: t('issues.nav.duplicates'), count: dups?.length ?? null, tone: dups?.length ? 'accent' : 'ok' },
    { id: 'cleanup', icon: Wand2, label: t('issues.nav.cleanup'), count: cleanupTotal, tone: cleanupTotal ? 'accent' : 'ok' },
    { id: 'history', icon: History, label: t('issues.nav.history'), count: historyOpen || null, tone: 'ok' },
    { id: 'hidden', icon: EyeOff, label: t('issues.nav.hidden'), count: hiddenTotal || null, tone: 'ok' }
  ]

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-border/40 p-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <ShieldAlert className="h-5 w-5 shrink-0 text-primary" />
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">{t('issues.title')}</h2>
            <p className="truncate text-xs text-muted-foreground">{t('issues.subtitle')}</p>
          </div>
        </div>
        <Button size="sm" variant="outline" className="shrink-0 gap-2" onClick={rescanAll} disabled={loading || dupLoading}>
          <RefreshCw className={cn('h-4 w-4', (loading || dupLoading) && 'animate-spin')} />
          {t('issues.rescan')}
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Section menu: a column on wide screens, a scrolling row on narrow ones. */}
        <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-border/40 px-3 py-2 lg:w-56 lg:flex-col lg:overflow-visible lg:border-b-0 lg:border-r lg:px-2 lg:py-3">
          {nav.map((n) => (
            <button
              key={n.id}
              onClick={() => setSection(n.id)}
              className={cn(
                'flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                section === n.id ? 'bg-primary/10 text-foreground' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              <n.icon className={cn('h-4 w-4 shrink-0', section === n.id && 'text-primary')} />
              <span className="whitespace-nowrap lg:flex-1 lg:text-left">{n.label}</span>
              <CountBadge count={n.count} tone={n.tone} />
            </button>
          ))}
        </nav>

        <div className="min-h-0 min-w-0 flex-1">
          {section === 'overview' && (
            <Overview
              issues={issues}
              sev={sev}
              dups={dups}
              summary={summary}
              historyOpen={historyOpen}
              onOpen={setSection}
              onOpenCleanup={openCleanup}
            />
          )}
          {section === 'anomalies' && <AnomaliesPanel issues={issues ?? []} onRescan={scan} onDataChanged={dataChanged} />}
          {section === 'duplicates' && (
            <DuplicatesPanel
              dups={dups}
              loading={dupLoading}
              onScan={scanDups}
              onDismissed={(c) => {
                setDups((prev) => prev?.filter((d) => !(d.aId === c.aId && d.bId === c.bId)) ?? null)
                void loadHidden()
              }}
              onDataChanged={async () => {
                await dataChanged()
                await scanDups()
              }}
            />
          )}
          {section === 'cleanup' && (
            <CleanupPanel kind={kind} onKindChange={setKind} counts={summary} nonce={nonce} onChanged={valuesChanged} />
          )}
          {section === 'history' && <HistoryPanel rows={history} onChanged={valuesChanged} />}
          {section === 'hidden' && <HiddenPanel hidden={hidden} onRestore={(k, key) => void restoreHidden(k, key)} />}
        </div>
      </div>
    </div>
  )
}

/** What was found and where to start. */
function Overview({
  issues,
  sev,
  dups,
  summary,
  historyOpen,
  onOpen,
  onOpenCleanup
}: {
  issues: SanityIssue[] | null
  sev: { high: number; medium: number; low: number }
  dups: DuplicateCandidate[] | null
  summary: Record<ValueKind, number> | null
  historyOpen: number | null
  onOpen: (s: Section) => void
  onOpenCleanup: (k?: ValueKind) => void
}): JSX.Element {
  const { t } = useTranslation()
  const nIssues = issues?.length ?? 0
  const nDups = dups?.length ?? 0
  const nCleanup = summary ? VALUE_KINDS.reduce((s, k) => s + summary[k], 0) : 0
  const loaded = issues !== null && dups !== null && summary !== null
  const allClean = loaded && nIssues + nDups + nCleanup === 0

  const card = (
    icon: LucideIcon,
    title: string,
    body: string,
    count: number,
    tone: Tone,
    action: () => void,
    extra?: JSX.Element
  ): JSX.Element => {
    const Icon = icon
    return (
      <div className="flex flex-col gap-2 rounded-2xl border border-border/40 bg-secondary/30 p-4">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-primary" />
          <p className="flex-1 text-sm font-semibold">{title}</p>
          <span className={cn('rounded-full px-2 py-0.5 text-xs font-bold tabular-nums', count ? (tone === 'danger' ? 'bg-destructive/15 text-destructive' : tone === 'warn' ? 'bg-amber-500/15 text-amber-600 dark:text-amber-500' : 'bg-primary/15 text-primary') : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400')}>
            {count || <CheckCircle2 className="h-3.5 w-3.5" />}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">{body}</p>
        {extra}
        <Button size="sm" variant={count ? 'default' : 'outline'} className="mt-auto h-8 w-fit gap-1.5 self-start" onClick={action}>
          {t('issues.overview.open')} <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    )
  }

  return (
    <ScrollArea className="h-full">
      <div className="mx-auto max-w-4xl space-y-4 p-4">
        <div
          className={cn(
            'flex items-center gap-3 rounded-2xl border p-4',
            allClean ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-primary/25 bg-primary/5'
          )}
        >
          {allClean ? <CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-500" /> : <ShieldAlert className="h-8 w-8 shrink-0 text-primary" />}
          <div className="min-w-0">
            <p className="text-sm font-semibold">
              {!loaded ? t('common.loading') : allClean ? t('issues.overview.allClean') : t('issues.overview.found', { count: nIssues + nDups + nCleanup })}
            </p>
            <p className="text-xs text-muted-foreground">{t('issues.overview.intro')}</p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {card(
            AlertTriangle,
            t('issues.nav.anomalies'),
            t('issues.overview.anomaliesBody'),
            nIssues,
            sev.high ? 'danger' : sev.medium ? 'warn' : 'accent',
            () => onOpen('anomalies'),
            nIssues ? (
              <p className="flex flex-wrap gap-2 text-[11px]">
                <span className="text-destructive">{t('issues.sev.high')}: {sev.high}</span>
                <span className="text-amber-600 dark:text-amber-500">{t('issues.sev.medium')}: {sev.medium}</span>
                <span className="text-sky-600 dark:text-sky-400">{t('issues.sev.low')}: {sev.low}</span>
              </p>
            ) : undefined
          )}
          {card(Users2, t('issues.nav.duplicates'), t('issues.overview.duplicatesBody'), nDups, 'accent', () => onOpen('duplicates'))}
        </div>

        <div className="rounded-2xl border border-border/40 bg-secondary/30 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Wand2 className="h-4 w-4 text-primary" />
            <p className="flex-1 text-sm font-semibold">{t('issues.overview.cleanupTitle')}</p>
            <Button size="sm" className="h-8 gap-1.5" onClick={() => onOpenCleanup()}>
              <Wand2 className="h-3.5 w-3.5" />
              {t('issues.overview.startWizard')}
            </Button>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{t('issues.overview.cleanupBody')}</p>
          <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-1.5">
            {VALUE_KINDS.map((k) => {
              const Icon = KIND_ICON[k]
              const n = summary?.[k] ?? null
              return (
                <button
                  key={k}
                  onClick={() => onOpenCleanup(k)}
                  className="flex items-center gap-2 rounded-xl border border-border/40 bg-background/50 px-3 py-2 text-left text-sm transition-colors hover:border-primary/40 hover:bg-primary/5"
                >
                  <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate" title={t(`issues.kind.${k}`)}>
                    {t(`issues.kind.${k}`)}
                  </span>
                  {n === null ? null : n ? (
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-primary">
                      {t('issues.overview.suggestions', { count: n })}
                    </span>
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {historyOpen ? (
          <button
            onClick={() => onOpen('history')}
            className="flex w-full items-center gap-2 rounded-2xl border border-border/40 bg-secondary/20 px-4 py-3 text-left text-xs text-muted-foreground transition-colors hover:bg-accent/40"
          >
            <History className="h-4 w-4 shrink-0" />
            <span className="flex-1">{t('issues.overview.historyBody', { count: historyOpen })}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
    </ScrollArea>
  )
}
