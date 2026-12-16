import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import {
  AlertTriangle,
  ArrowDownUp,
  Check,
  CheckCircle2,
  ChevronRight,
  Loader2,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  Trash2,
  TreeDeciduous,
  UserRound,
  X
} from 'lucide-react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { FsPersonSyncDialog } from '@/components/person/FsPersonSyncDialog'
import { useAppStore, type FsScanResult } from '@/store/useAppStore'
import { useSettings } from '@/store/useSettings'
import { useFsMode } from '@/hooks/useFsMode'
import { isFamilySearchId } from '@/lib/familySearchSearch'
import { cn, fullName } from '@/lib/utils'
import {
  FS_SCAN_SORTS,
  fsScanChangeCount,
  loadFsScanView,
  orderFsScanResults,
  saveFsScanView,
  type FsScanSort,
  type FsScanView
} from '@/lib/fsScanOrder'

/**
 * Read-only FamilySearch change scan. Iterates every FS-linked person and
 * reports (WITHOUT importing anything) where FamilySearch data changed, new
 * data appeared, data was deleted, or a person was deleted/merged. Runs in the
 * store so it keeps going when minimized; results badge the tree cards live.
 * The finished list is a worklist: it stays until dismissed, each row can be
 * refreshed or its full profile opened (the list waits in the corner pill).
 * Refreshed rows — and rows ticked off by hand — count as done: struck through
 * at the end of the list, or hidden, so what is left stays in view. The order
 * (most / fewest changes, name, scan order) is the user's choice.
 */
export function FsScanDialog({ onOpenPerson }: { onOpenPerson: (personId: string) => void }): JSX.Element | null {
  const { t, i18n } = useTranslation()
  const scan = useAppStore((s) => s.fsScan)
  const minimized = useAppStore((s) => s.fsScanMinimized)
  const setMinimized = useAppStore((s) => s.setFsScanMinimized)
  const cancel = useAppStore((s) => s.cancelFsScan)
  const clear = useAppStore((s) => s.clearFsScan)
  const setDone = useAppStore((s) => s.setFsScanDone)
  const openProfile = useAppStore((s) => s.openProfile)
  const peopleById = useAppStore((s) => s.peopleById)
  const [view, setView] = useState<FsScanView>(loadFsScanView)

  if (!scan || minimized) return null

  const update = (patch: Partial<FsScanView>): void => {
    const next = { ...view, ...patch }
    saveFsScanView(next)
    setView(next)
  }
  /** The tree's current name (renamed since, UI language), the scan's as fallback. */
  const nameOf = (r: FsScanResult): string => {
    const p = peopleById.get(r.personId)
    return p ? fullName(p) : r.name
  }
  const changed = scan.results.filter((r) => r.status === 'changed')
  const deleted = scan.results.filter((r) => r.status === 'deleted')
  const ordered = orderFsScanResults(scan.results, view.sort, nameOf, i18n.language)
  const finished = ordered.filter((r) => r.done).length
  const left = ordered.length - finished
  const rows = view.hideDone ? ordered.filter((r) => !r.done) : ordered
  const hidden = ordered.length - rows.length
  const pct = scan.total ? Math.round((scan.done / scan.total) * 100) : 100
  /** Once the scan is over, the bar measures the work done on the list. */
  const working = !scan.running && ordered.length > 0
  const workPct = ordered.length ? Math.round((finished / ordered.length) * 100) : 0

  /** The full profile opens; the list waits minimized in the corner pill. */
  const toProfile = (personId: string): void => {
    setMinimized(true)
    openProfile(personId)
  }
  const profileBtn = (personId: string): JSX.Element => (
    <button
      data-testid="fs-scan-open-profile"
      onClick={(e) => {
        e.stopPropagation()
        toProfile(personId)
      }}
      onKeyDown={(e) => e.stopPropagation()}
      title={t('fsScan.openProfileHint')}
      className="flex shrink-0 items-center gap-1 rounded-md border border-border bg-background/60 px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
    >
      <UserRound className="h-3.5 w-3.5" />
      {t('fsScan.openProfile')}
    </button>
  )
  const doneBtn = (r: FsScanResult): JSX.Element => {
    const label = r.done ? t('fsScan.markUndone') : t('fsScan.markDone')
    return (
      <button
        data-testid="fs-scan-toggle-done"
        onClick={(e) => {
          e.stopPropagation()
          setDone(r.personId, !r.done)
        }}
        onKeyDown={(e) => e.stopPropagation()}
        title={label}
        aria-label={label}
        className="flex shrink-0 items-center rounded-md border border-border bg-background/60 px-1.5 py-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        {r.done ? <RotateCcw className="h-4 w-4" /> : <Check className="h-4 w-4" />}
      </button>
    )
  }
  const row = (r: FsScanResult): JSX.Element => {
    const isDeleted = r.status === 'deleted'
    const count = fsScanChangeCount(r)
    const refresh = (): void => onOpenPerson(r.personId)
    return (
      <div
        key={r.personId}
        data-testid={isDeleted ? 'fs-scan-deleted-row' : 'fs-scan-row'}
        data-done={r.done ? 'true' : undefined}
        {...(isDeleted
          ? {}
          : {
              role: 'button',
              tabIndex: 0,
              onClick: refresh,
              onKeyDown: (e: React.KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  refresh()
                }
              },
              title: t('fsScan.syncHint')
            })}
        className={cn(
          'flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors',
          isDeleted ? 'border-rose-500/40 bg-rose-500/10' : 'cursor-pointer border-border hover:bg-accent',
          r.done && 'border-border/60 bg-muted/30 opacity-70 hover:opacity-100'
        )}
      >
        {r.done ? (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
        ) : isDeleted ? (
          <Trash2 className="h-4 w-4 shrink-0 text-rose-600" />
        ) : (
          <RefreshCw className="h-4 w-4 shrink-0 text-emerald-600" />
        )}
        <span className={cn('min-w-0 truncate font-medium', r.done && 'text-muted-foreground line-through')}>
          {nameOf(r)}
        </span>
        <span className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-1.5 text-xs text-muted-foreground">
          {r.done ? (
            <span className="font-medium text-emerald-700 dark:text-emerald-400">
              {r.done === 'synced' ? t('fsScan.synced') : t('fsScan.doneManual')}
            </span>
          ) : isDeleted ? (
            <span>{t('fsScan.deletedTag')}</span>
          ) : (
            <>
              <span
                data-testid="fs-scan-count"
                title={t('fsScan.totalChanges', { count })}
                className="rounded-full bg-emerald-500/10 px-1.5 font-semibold tabular-nums text-emerald-700 dark:text-emerald-400"
              >
                {count}
              </span>
              {r.fields > 0 && <span>{t('fsScan.fields', { count: r.fields })}</span>}
              {r.relatives > 0 && <span>{t('fsScan.relatives', { count: r.relatives })}</span>}
              {r.content > 0 && <span>{t('fsScan.content', { count: r.content })}</span>}
              {r.removed > 0 && (
                <span className="text-rose-600 dark:text-rose-400">{t('fsScan.removed', { count: r.removed })}</span>
              )}
            </>
          )}
        </span>
        {doneBtn(r)}
        {profileBtn(r.personId)}
      </div>
    )
  }

  return (
    <Dialog open onOpenChange={(v) => !v && setMinimized(true)}>
      <DialogContent className="max-w-xl" data-testid="fs-scan-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-16">
            <TreeDeciduous className="h-5 w-5 shrink-0 text-emerald-600" />
            <span>{t('fsScan.title')}</span>
          </DialogTitle>
        </DialogHeader>

        {/* Minimize is offered prominently — the scan keeps running in the bg. */}
        <button
          onClick={() => setMinimized(true)}
          title={t('fsScan.minimize')}
          className="absolute right-12 top-4 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <Minimize2 className="h-4 w-4" />
        </button>

        <p className="text-sm text-muted-foreground">{t('fsScan.intro')}</p>

        {/* Progress: the scan while it runs, then the work done on the list. */}
        {working ? (
          <div className="space-y-1.5" data-testid="fs-scan-progress">
            <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs">
              <span className="font-medium text-foreground">
                {t('fsScan.progress', { done: finished, total: ordered.length })}
                <span className="font-normal text-muted-foreground"> · {t('fsScan.left', { count: left })}</span>
              </span>
              <span className="text-muted-foreground">{t('fsScan.checked', { done: scan.done, total: scan.total })}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${workPct}%` }} />
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {scan.running ? t('fsScan.scanning') : t('fsScan.done')} · {scan.done}/{scan.total}
              </span>
              <span>{pct}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        {/* Summary chips */}
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 font-medium text-emerald-700 dark:text-emerald-400">
            {t('fsScan.changedCount', { count: changed.length })}
          </span>
          {deleted.length > 0 && (
            <span className="rounded-full bg-rose-500/10 px-2.5 py-1 font-medium text-rose-700 dark:text-rose-400">
              {t('fsScan.deletedCount', { count: deleted.length })}
            </span>
          )}
        </div>

        {/* How the list is shown — remembered for the next scan. */}
        {ordered.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <label className="flex items-center gap-2">
              <ArrowDownUp className="h-3.5 w-3.5 shrink-0" />
              <span>{t('fsScan.sortLabel')}</span>
              <select
                data-testid="fs-scan-sort"
                value={view.sort}
                onChange={(e) => update({ sort: e.target.value as FsScanSort })}
                className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
              >
                {FS_SCAN_SORTS.map((s) => (
                  <option key={s} value={s}>
                    {t(`fsScan.sort_${s}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                data-testid="fs-scan-hide-done"
                className="accent-emerald-600"
                checked={view.hideDone}
                onChange={(e) => update({ hideDone: e.target.checked })}
              />
              {t('fsScan.hideDone')}
            </label>
          </div>
        )}

        {/* Results */}
        <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1" data-testid="fs-scan-list">
          {rows.map(row)}
          {working && left === 0 && (
            <p className="flex items-center justify-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-center text-sm font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {t('fsScan.allDone')}
            </p>
          )}
          {hidden > 0 && (
            <button
              data-testid="fs-scan-show-done"
              onClick={() => update({ hideDone: false })}
              className="w-full rounded-md py-1.5 text-center text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {t('fsScan.hiddenDone', { count: hidden })} · <span className="font-medium">{t('fsScan.showDone')}</span>
            </button>
          )}
          {!scan.running && ordered.length === 0 && (
            <p className="rounded-lg border border-border bg-muted/40 p-3 text-center text-sm text-muted-foreground">
              {t('fsScan.allUpToDate')}
            </p>
          )}
        </div>

        {working && <p className="text-xs text-muted-foreground">{t('fsScan.keepHint')}</p>}

        <DialogFooter>
          {scan.running ? (
            <>
              <Button variant="outline" onClick={cancel} className="gap-2">
                <AlertTriangle className="h-4 w-4" /> {t('fsScan.stop')}
              </Button>
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> {t('fsScan.running')}
              </span>
            </>
          ) : ordered.length > 0 ? (
            <>
              <Button variant="outline" onClick={clear} data-testid="fs-scan-dismiss">
                {t('fsScan.dismiss')}
              </Button>
              <Button onClick={() => setMinimized(true)} data-testid="fs-scan-close">
                {t('fsScan.finish')}
              </Button>
            </>
          ) : (
            <Button onClick={clear} className="gap-2">
              {t('fsScan.finish')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Floating pill while the scan runs minimized, and afterwards the way back to
 *  the kept list (× dismisses it). Sits right of the sidebar, in every view. */
export function FsScanPill(): JSX.Element | null {
  const { t } = useTranslation()
  const scan = useAppStore((s) => s.fsScan)
  const minimized = useAppStore((s) => s.fsScanMinimized)
  const setMinimized = useAppStore((s) => s.setFsScanMinimized)
  const clear = useAppStore((s) => s.clearFsScan)
  // The FamilySearch import pill uses the same corner — stack above it.
  const importing = useAppStore((s) => s.fsImport !== null)
  const collapsed = useSettings((s) => s.sidebarCollapsed)

  if (!scan || !minimized) return null
  const open = scan.results.filter((r) => r.status !== 'ok' && !r.done).length
  const pct = scan.total ? Math.round((scan.done / scan.total) * 100) : 100

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      style={{ left: collapsed ? '4.75rem' : '15rem', bottom: importing ? '5.5rem' : '1rem' }}
      className="glass-strong fixed z-[120] flex items-center overflow-hidden rounded-2xl border-2 border-emerald-500/60 text-sm shadow-xl shadow-emerald-500/20 ring-1 ring-emerald-500/20"
    >
      <button
        data-testid="fs-scan-pill"
        onClick={() => setMinimized(false)}
        className="group relative flex items-center gap-3 py-2.5 pl-3 pr-3 transition-colors hover:bg-emerald-500/10"
      >
        {/* Pulsing glow while scanning. */}
        {scan.running && (
          <motion.span
            className="absolute inset-0 -z-10 bg-emerald-500/10"
            animate={{ opacity: [0.3, 0.7, 0.3] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600">
          {scan.running ? <Loader2 className="h-5 w-5 animate-spin" /> : <TreeDeciduous className="h-5 w-5" />}
        </span>
        <span className="flex flex-col items-start leading-tight">
          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
            {scan.running
              ? t('fsScan.pillScanning', { pct })
              : open > 0
                ? t('fsScan.pillDone', { count: open })
                : t('fsScan.pillAllDone')}
          </span>
          <span className="flex items-center gap-0.5 text-[11px] text-muted-foreground">
            {scan.running ? t('fsScan.pillOpen') : t('fsScan.pillBack')}
            <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
          </span>
        </span>
        <Maximize2 className="h-4 w-4 shrink-0 text-emerald-600/70" />
      </button>
      {!scan.running && (
        <button
          data-testid="fs-scan-pill-dismiss"
          onClick={clear}
          title={t('fsScan.dismiss')}
          className="self-stretch border-l border-emerald-500/30 px-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </motion.div>
  )
}

/**
 * Global home of the FamilySearch change list (mounted once, in App): the scan
 * dialog, its pill and the one-person refresh — so the list survives leaving
 * the tree for a person's full profile and is one click away from any view.
 * Also answers the tree cards' "update available" badges (`fs-open-sync`).
 */
export function FsScanHost(): JSX.Element {
  const fsMode = useFsMode()
  const [target, setTarget] = useState<{ personId: string; fid: string } | null>(null)
  const open = (personId: string): void => {
    const p = useAppStore.getState().peopleById.get(personId)
    if (p && isFamilySearchId(p.fsId)) setTarget({ personId, fid: p.fsId! })
  }
  useEffect(() => {
    const onOpen = (e: Event): void => {
      const personId = (e as CustomEvent<{ personId: string }>).detail?.personId
      if (personId) open(personId)
    }
    window.addEventListener('fs-open-sync', onOpen)
    return () => window.removeEventListener('fs-open-sync', onOpen)
  }, [])

  return (
    <>
      {fsMode && <FsScanDialog onOpenPerson={open} />}
      {fsMode && <FsScanPill />}
      {target && (
        <FsPersonSyncDialog
          open
          onOpenChange={(v) => !v && setTarget(null)}
          personId={target.personId}
          fid={target.fid}
          onApplied={async () => {
            await useAppStore.getState().refreshAll()
            useAppStore.getState().bumpPersonSync()
          }}
        />
      )}
    </>
  )
}
