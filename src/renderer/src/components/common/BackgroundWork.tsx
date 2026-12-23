import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { CircleCheck, CircleX, Loader2, Square, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { MediaDownloadProgress } from '@shared/types'
import { Button } from '@/components/ui/button'
import { IconTile } from '@/components/ui/icon-tile'
import { useFsMode } from '@/hooks/useFsMode'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useSettings } from '@/store/useSettings'

const SIGNS = { running: Loader2, done: CircleCheck, failed: CircleX }

/** One thing that goes on while the program is used for something else. */
function WorkCard({
  state,
  title,
  note,
  progress,
  onOpen,
  onStop,
  onClose,
  testId
}: {
  state: keyof typeof SIGNS
  title: string
  note?: string | false
  /** How much of it is done, from 0 to 1, if that is known. */
  progress?: number | false
  onOpen?: () => void
  onStop?: () => void
  onClose?: () => void
  testId?: string
}): JSX.Element {
  const { t } = useTranslation()
  const Sign = SIGNS[state]
  const what = (
    <>
      <IconTile tone={state === 'failed' ? 'danger' : 'brand'}>
        <Sign className={cn(state === 'running' && 'animate-spin')} />
      </IconTile>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold leading-5">{title}</span>
        {note && <span className="block truncate text-xs tabular-nums leading-4 text-muted-foreground">{note}</span>}
      </span>
    </>
  )
  const place = 'flex min-w-0 flex-1 items-center gap-3 p-3 text-left'
  const button = { variant: 'ghost', size: 'icon', className: 'h-8 w-8 rounded-lg text-muted-foreground' } as const
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass-strong pointer-events-auto overflow-hidden rounded-2xl"
    >
      <div className="flex items-center pr-2">
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            data-testid={testId}
            className={cn(
              place,
              'rounded-2xl transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
            )}
          >
            {what}
          </button>
        ) : (
          <div className={place} data-testid={testId}>
            {what}
          </div>
        )}
        {onStop && (
          <Button {...button} title={t('fsImport.stop')} onClick={onStop}>
            <Square />
          </Button>
        )}
        {onClose && (
          <Button {...button} title={t('common.close')} onClick={onClose} data-testid={testId && `${testId}-dismiss`}>
            <X />
          </Button>
        )}
      </div>
      {progress !== undefined && progress !== false && (
        <div className="h-1 bg-foreground/[0.07]">
          <div className="h-full bg-primary transition-[width]" style={{ width: `${progress * 100}%` }} />
        </div>
      )}
    </motion.div>
  )
}

function RunningImport({ phase, name, count }: { phase: string; name: string; count: number }): JSX.Element {
  const { t } = useTranslation()
  const [stopping, setStopping] = useState(false)
  const stop = (): void => {
    setStopping(true)
    void window.api.familysearch.cancel()
  }
  const doing = phase === 'auth' ? 'fs.phaseAuth' : phase === 'enriching' ? 'fsImport.enriching' : 'fsImport.growing'
  return (
    <WorkCard
      state="running"
      title={t(doing)}
      note={!!name && t('fs.importingCount', { name, count })}
      onStop={stopping ? undefined : stop}
    />
  )
}

/** A tree being fetched from FamilySearch; it can be watched growing meanwhile. */
function ImportCard(): JSX.Element | null {
  const { t } = useTranslation()
  const work = useAppStore((s) => s.fsImport)
  const clear = useAppStore((s) => s.clearFsImport)
  if (!work) return null
  if (work.running) return <RunningImport {...work} />
  return work.phase === 'error' ? (
    <WorkCard state="failed" title={t('fs.importFailed')} onClose={clear} />
  ) : (
    <WorkCard state="done" title={t('fsImport.finished')} note={t('fsImport.done', work)} onClose={clear} />
  )
}

/** The search for changes on FamilySearch while its window is closed, and afterwards
 *  the way back to the list, which is kept until it is thrown away. */
function ScanCard(): JSX.Element | null {
  const { t } = useTranslation()
  const scan = useAppStore((s) => s.fsScan)
  const minimized = useAppStore((s) => s.fsScanMinimized)
  const setMinimized = useAppStore((s) => s.setFsScanMinimized)
  const clear = useAppStore((s) => s.clearFsScan)
  if (!scan || !minimized) return null
  const { running, done, total, results } = scan
  const left = results.filter((r) => r.status !== 'ok' && !r.done).length
  return (
    <WorkCard
      state={running ? 'running' : 'done'}
      title={t('fsScan.pillTitle')}
      note={
        running
          ? `${t('fsScan.scanning')} · ${done}/${total}`
          : left
            ? t('fsScan.pillDone', { count: left })
            : t('fsScan.pillAllDone')
      }
      progress={running && total > 0 && done / total}
      onOpen={() => setMinimized(false)}
      onClose={running ? undefined : clear}
      testId="fs-scan-pill"
    />
  )
}

/** Pictures an imported file only has links to. */
function PicturesCard(): JSX.Element | null {
  const { t } = useTranslation()
  const refreshAll = useAppStore((s) => s.refreshAll)
  const [work, setWork] = useState<MediaDownloadProgress | null>(null)
  const finished = !!work && work.done >= work.total

  useEffect(() => window.api.media.onDownloadProgress((p) => setWork(p.total ? p : null)), [])
  useEffect(() => {
    if (!finished) return
    // Faces that have just arrived show up at once.
    void refreshAll()
    const gone = setTimeout(() => setWork(null), 6000)
    return () => clearTimeout(gone)
  }, [finished, refreshAll])

  if (!work) return null
  const { done, total, ok, failed } = work
  return (
    <WorkCard
      state={finished ? 'done' : 'running'}
      title={t('media.downloadTitle')}
      note={[
        finished ? t('media.downloadDone', { ok }) : `${done} / ${total}`,
        failed > 0 && t('media.downloadFailed', { n: failed })
      ]
        .filter(Boolean)
        .join(' · ')}
      progress={!finished && done / total}
      onClose={finished ? () => setWork(null) : undefined}
    />
  )
}

/** The corner beside the sidebar where whatever runs in the background can be seen. */
export function BackgroundWork(): JSX.Element {
  const collapsed = useSettings((s) => s.sidebarCollapsed)
  const fsMode = useFsMode()
  return (
    <div
      // Above every page, below the dialogs; in a small window also above the tools of the drawings.
      className="pointer-events-none fixed bottom-16 z-40 flex w-80 flex-col gap-2 xl:bottom-4"
      style={{ left: collapsed ? '5rem' : '15rem' }}
    >
      <PicturesCard />
      {fsMode && <ScanCard />}
      <ImportCard />
    </div>
  )
}
