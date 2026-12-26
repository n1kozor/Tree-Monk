import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowDownUp,
  Check as CheckIcon,
  CheckCircle2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  TreeDeciduous,
  UserRound
} from 'lucide-react'
import { FsPersonSyncDialog } from '@/components/person/FsPersonSyncDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Check } from '@/components/ui/check'
import { Dialog, DialogContent, DialogFooter, DialogHeader, FadeOut } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/notice'
import { Select } from '@/components/ui/select'
import { useFsMode } from '@/hooks/useFsMode'
import { isFamilySearchId } from '@/lib/familySearchSearch'
import {
  FS_SCAN_SORTS,
  fsScanChangeCount,
  loadFsScanView,
  orderFsScanResults,
  saveFsScanView,
  type FsScanView
} from '@/lib/fsScanOrder'
import { cn, fullName } from '@/lib/utils'
import { useAppStore, type FsScanResult } from '@/store/useAppStore'

type Scan = NonNullable<ReturnType<typeof useAppStore.getState>['fsScan']>

/**
 * Read-only FamilySearch change scan. Iterates every FS-linked person and
 * reports (WITHOUT importing anything) where FamilySearch data changed, new
 * data appeared, data was deleted, or a person was deleted/merged. Runs in the
 * store so it keeps going when minimized; results badge the tree cards live.
 * The finished list is a worklist: it stays until dismissed, each row can be
 * refreshed or its full profile opened (the list waits in the corner).
 * Refreshed rows — and rows ticked off by hand — count as done: struck through
 * at the end of the list, or hidden, so what is left stays in view. The order
 * (most / fewest changes, name, scan order) is the user's choice.
 */
function FsScanDialog({ scan, onOpenPerson }: { scan: Scan; onOpenPerson: (personId: string) => void }): JSX.Element {
  const { t, i18n } = useTranslation()
  const setMinimized = useAppStore((s) => s.setFsScanMinimized)
  const cancel = useAppStore((s) => s.cancelFsScan)
  const clear = useAppStore((s) => s.clearFsScan)
  const openProfile = useAppStore((s) => s.openProfile)
  const peopleById = useAppStore((s) => s.peopleById)
  const [view, setView] = useState<FsScanView>(loadFsScanView)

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
  const askQuery = useAppStore((s) => s.askQuery)
  const unlinked = Math.max(0, peopleById.size - scan.total)
  const firstLooks = scan.results.filter((r) => r.isFirstLook).length
  const changed = scan.results.filter((r) => r.status === 'changed').length
  const deleted = scan.results.filter((r) => r.status === 'deleted').length
  const ordered = orderFsScanResults(scan.results, view.sort, nameOf, i18n.language)
  const finished = ordered.filter((r) => r.done).length
  const left = ordered.length - finished
  const rows = view.hideDone ? ordered.filter((r) => !r.done) : ordered
  const hidden = ordered.length - rows.length
  /** Once the scan is over, the bar measures the work done on the list. */
  const working = !scan.running && ordered.length > 0

  return (
    <Dialog open onOpenChange={(v) => !v && setMinimized(true)}>
      <DialogContent className="max-w-xl" data-testid="fs-scan-dialog">
        <DialogHeader icon={TreeDeciduous} title={t('fsScan.title')} note={t('fsScan.intro')} />
        {working ? (
          <Progress
            of={finished / ordered.length}
            label={
              <span className="font-medium text-foreground">
                {t('fsScan.progress', { done: finished, total: ordered.length })}
                <span className="font-normal text-muted-foreground"> · {t('fsScan.left', { count: left })}</span>
              </span>
            }
            aside={t('fsScan.checked', { done: scan.done, total: scan.total })}
            data-testid="fs-scan-progress"
          />
        ) : (
          <Progress
            of={scan.total ? scan.done / scan.total : 1}
            label={`${t(scan.running ? 'fsScan.scanning' : 'fsScan.done')} · ${scan.done}/${scan.total}`}
            aside={`${scan.total ? Math.round((scan.done / scan.total) * 100) : 100}%`}
          />
        )}

        <div className="flex flex-wrap gap-1.5">
          <Badge tone="brand">{t('fsScan.changedCount', { count: changed })}</Badge>
          {deleted > 0 && <Badge tone="danger">{t('fsScan.deletedCount', { count: deleted })}</Badge>}
        </div>

        {scan.failed > 0 && <Notice>{t('fsScan.failed', { count: scan.failed })}</Notice>}

        {/* How the list is shown — remembered for the next scan. */}
        {ordered.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <Select
              icon={<ArrowDownUp />}
              label={t('fsScan.sortLabel')}
              value={view.sort}
              onChange={(sort) => update({ sort })}
              options={FS_SCAN_SORTS.map((value) => ({ value, label: t(`fsScan.sort_${value}`) }))}
              data-testid="fs-scan-sort"
            />
            <Check
              label={t('fsScan.hideDone')}
              checked={view.hideDone}
              onChange={(hideDone) => update({ hideDone })}
              data-testid="fs-scan-hide-done"
            />
          </div>
        )}

        <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1" data-testid="fs-scan-list">
          {rows.map((r) => (
            <ScanRow
              key={r.personId}
              result={r}
              name={nameOf(r)}
              onRefresh={() => onOpenPerson(r.personId)}
              onProfile={() => {
                // The list waits minimized in the corner.
                setMinimized(true)
                openProfile(r.personId)
              }}
            />
          ))}
          {working && left === 0 && (
            <p className="flex items-center justify-center gap-2 rounded-xl bg-primary/10 p-3 text-center text-[13px] font-medium text-primary">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {t('fsScan.allDone')}
            </p>
          )}
          {hidden > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="w-full font-normal text-muted-foreground"
              data-testid="fs-scan-show-done"
              onClick={() => update({ hideDone: false })}
            >
              {t('fsScan.hiddenDone', { count: hidden })} · <span className="font-medium">{t('fsScan.showDone')}</span>
            </Button>
          )}
          {!scan.running && ordered.length === 0 && !scan.failed && (
            <p className="rounded-xl border border-border bg-card p-3 text-center text-[13px] text-muted-foreground">
              {t('fsScan.allUpToDate')}
            </p>
          )}
        </div>

        {(working || firstLooks > 0 || unlinked > 0) && (
          <div className="space-y-1.5 text-xs leading-4 text-muted-foreground">
            {firstLooks > 0 && <p data-testid="fs-scan-first-look">{t('fsScan.firstLook', { count: firstLooks })}</p>}
            {unlinked > 0 && (
              <p data-testid="fs-scan-unlinked">
                {t('fsScan.unlinked', { count: unlinked })}{' '}
                <button
                  type="button"
                  className="font-medium text-primary hover:underline"
                  onClick={() => {
                    setMinimized(true)
                    askQuery({ combinator: 'AND', rules: [{ field: 'fsId', operator: 'isEmpty', value: '' }] })
                  }}
                >
                  {t('fsScan.showUnlinked')}
                </button>
              </p>
            )}
            {working && <p>{t('fsScan.keepHint')}</p>}
          </div>
        )}

        <DialogFooter className="items-center">
          {scan.running ? (
            <>
              <span className="mr-auto flex items-center gap-2 text-[13px] text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> {t('fsScan.running')}
              </span>
              <Button variant="outline" onClick={cancel}>
                {t('fsScan.stop')}
              </Button>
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
            <Button onClick={clear}>{t('fsScan.finish')}</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Progress({
  of,
  label,
  aside,
  'data-testid': testId
}: {
  /** How much of it is done, from 0 to 1. */
  of: number
  label: React.ReactNode
  aside: React.ReactNode
  'data-testid'?: string
}): JSX.Element {
  return (
    <div className="space-y-1.5 text-xs text-muted-foreground" data-testid={testId}>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <span>{label}</span>
        <span>{aside}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.round(of * 100)}%` }} />
      </div>
    </div>
  )
}

/** Somebody whose data differ; a click on the row looks at the differences. */
function ScanRow({
  result: r,
  name,
  onRefresh,
  onProfile
}: {
  result: FsScanResult
  name: string
  onRefresh: () => void
  onProfile: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const setDone = useAppStore((s) => s.setFsScanDone)
  const gone = r.status === 'deleted'
  const count = fsScanChangeCount(r)
  const doneLabel = t(r.done ? 'fsScan.markUndone' : 'fsScan.markDone')
  /** The buttons in the row are not the row. */
  const only = (act: () => void) => ({
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation()
      act()
    },
    onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation()
  })
  return (
    <div
      data-testid={gone ? 'fs-scan-deleted-row' : 'fs-scan-row'}
      data-done={r.done ? 'true' : undefined}
      {...(!gone && {
        role: 'button',
        tabIndex: 0,
        title: t('fsScan.syncHint'),
        onClick: onRefresh,
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          e.preventDefault()
          onRefresh()
        }
      })}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-[13px] transition-colors',
        r.done
          ? 'border-border/60 bg-muted/30 opacity-70 hover:opacity-100'
          : gone
            ? 'border-destructive/40 bg-destructive/10'
            : 'border-border bg-card hover:border-foreground/25',
        !gone && 'cursor-pointer'
      )}
    >
      {r.done ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />
      ) : gone ? (
        <Trash2 className="h-4 w-4 shrink-0 text-destructive" />
      ) : (
        <RefreshCw className="h-4 w-4 shrink-0 text-primary" />
      )}
      <span className={cn('min-w-0 truncate font-medium', r.done && 'text-muted-foreground line-through')}>{name}</span>
      <span className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-1.5 text-xs text-muted-foreground">
        {r.done ? (
          <span className="font-medium text-primary">{t(r.done === 'synced' ? 'fsScan.synced' : 'fsScan.doneManual')}</span>
        ) : gone ? (
          <span>{t('fsScan.deletedTag')}</span>
        ) : (
          <>
            <span
              data-testid="fs-scan-count"
              title={t('fsScan.totalChanges', { count })}
              className="rounded-full bg-primary/10 px-1.5 font-semibold tabular-nums text-primary"
            >
              {count}
            </span>
            {r.fields > 0 && <span>{t('fsScan.fields', { count: r.fields })}</span>}
            {r.relatives > 0 && <span>{t('fsScan.relatives', { count: r.relatives })}</span>}
            {r.content > 0 && <span>{t('fsScan.content', { count: r.content })}</span>}
            {r.removed > 0 && <span className="text-destructive">{t('fsScan.removed', { count: r.removed })}</span>}
          </>
        )}
      </span>
      <Button
        variant="outline"
        size="icon"
        className="h-8 w-8 rounded-lg text-muted-foreground"
        data-testid="fs-scan-toggle-done"
        title={doneLabel}
        aria-label={doneLabel}
        {...only(() => setDone(r.personId, !r.done))}
      >
        {r.done ? <RotateCcw /> : <CheckIcon />}
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="text-muted-foreground"
        data-testid="fs-scan-open-profile"
        title={t('fsScan.openProfileHint')}
        {...only(onProfile)}
      >
        <UserRound />
        {t('fsScan.openProfile')}
      </Button>
    </div>
  )
}

/**
 * Global home of the FamilySearch change list (mounted once, in App): the scan
 * dialog and the one-person refresh. Closed, the list waits in the corner
 * (BackgroundWork), so it survives leaving the tree for somebody's profile.
 * Also answers the tree cards' "update available" badges (`fs-open-sync`).
 */
export function FsScanHost(): JSX.Element {
  const fsMode = useFsMode()
  const scan = useAppStore((s) => s.fsScan)
  const minimized = useAppStore((s) => s.fsScanMinimized)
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
      <FadeOut>{fsMode && scan && !minimized && <FsScanDialog scan={scan} onOpenPerson={open} />}</FadeOut>
      <FadeOut>
        {target && <FsPersonSyncDialog {...target} onClose={() => setTarget(null)} />}
      </FadeOut>
    </>
  )
}
