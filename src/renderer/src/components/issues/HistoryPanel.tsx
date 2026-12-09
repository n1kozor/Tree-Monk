import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ArrowRight, History, Loader2, ScrollText, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { useAppStore } from '@/store/useAppStore'
import { cn } from '@/lib/utils'
import type { ValueMergeRecord } from '@shared/types'
import { Empty, KIND_ICON, quoteList } from './issuesShared'

/** Every unification done with the cleanup wizard, each undoable on its own. */
export function HistoryPanel({
  rows,
  onChanged
}: {
  rows: ValueMergeRecord[] | null
  /** After an undo: refresh the store, counts and this list. */
  onChanged: () => Promise<void>
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const q = (v: string): string => t('issues.q', { v })
  const setView = useAppStore((s) => s.setView)
  const [confirm, setConfirm] = useState<ValueMergeRecord | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const undo = async (r: ValueMergeRecord): Promise<void> => {
    setBusy(r.id)
    try {
      const u = await window.api.values.undo(r.id)
      toast.success(t('issues.history.undoDone', { count: u.restored }), {
        description: u.skipped ? t('issues.history.undoSkipped', { count: u.skipped }) : undefined
      })
      await onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const fmt = (iso: string): string => {
    try {
      return new Date(iso).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })
    } catch {
      return iso
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border/40 px-4 py-2.5">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">{t('issues.history.hint')}</p>
        <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={() => setView('audit')}>
          <ScrollText className="h-3.5 w-3.5" />
          {t('issues.history.openAudit')}
        </Button>
      </div>
      {!rows ? (
        <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> {t('common.loading')}
        </div>
      ) : rows.length === 0 ? (
        <Empty icon={<History className="h-10 w-10 text-muted-foreground/50" />} text={t('issues.history.empty')} />
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-1.5 p-4">
            {rows.map((r) => {
              const Icon = KIND_ICON[r.kind]
              return (
                <div
                  key={r.id}
                  className={cn(
                    'flex flex-wrap items-center gap-2 rounded-xl border border-border/40 bg-secondary/30 px-3 py-2 text-xs',
                    r.undone && 'opacity-60'
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0 text-primary" />
                  <span className="shrink-0 font-medium">{t(`issues.kind.${r.kind}`)}</span>
                  <span className="min-w-0 flex-1">
                    <span className={cn('text-muted-foreground', r.undone && 'line-through')}>{quoteList(r.sources, q, 6)}</span>{' '}
                    <ArrowRight className="inline h-3 w-3 align-[-2px] text-primary" />{' '}
                    <span className={cn('font-semibold', r.undone && 'line-through')}>{q(r.target)}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{t('issues.cleanup.fields', { count: r.changed })}</span>
                  <span className="shrink-0 text-muted-foreground">{fmt(r.createdAt)}</span>
                  {r.undone ? (
                    <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                      {t('issues.history.undone')}
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 shrink-0 gap-1 text-[11px]"
                      disabled={busy === r.id}
                      onClick={() => setConfirm(r)}
                    >
                      {busy === r.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Undo2 className="h-3 w-3" />}
                      {t('issues.history.undo')}
                    </Button>
                  )}
                </div>
              )
            })}
          </div>
        </ScrollArea>
      )}

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={t('issues.history.undoTitle')}
        confirmLabel={t('issues.history.undo')}
        destructive={false}
        onConfirm={() => {
          const r = confirm
          setConfirm(null)
          if (r) void undo(r)
        }}
      >
        <p>{t('issues.history.undoBody')}</p>
        {confirm && (
          <p className="mt-2 rounded-xl border border-border/40 bg-secondary/30 p-2 text-xs text-foreground">
            {q(confirm.target)} → {quoteList(confirm.sources, q, 6)}
          </p>
        )}
      </ConfirmDialog>
    </div>
  )
}
