import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ArrowRight, History, ScrollText, Undo2 } from 'lucide-react'
import type { ValueMergeRecord } from '@shared/types'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { EmptyState } from '@/components/common/EmptyState'
import { PageBody } from '@/components/layout/Page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { IconTile } from '@/components/ui/icon-tile'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useUndoUnify } from './useUnify'
import { KIND_ICON, quoteList } from './issuesShared'

/** Every unification so far; each can be taken back on its own. */
export function HistoryPanel({ rows }: { rows: ValueMergeRecord[] | null }): JSX.Element {
  const { t, i18n } = useTranslation()
  const setView = useAppStore((s) => s.setView)
  const undo = useUndoUnify()
  const [asked, setAsked] = useState<ValueMergeRecord | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const when = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })

  const takeBack = async ({ id }: ValueMergeRecord): Promise<void> => {
    setBusy(id)
    try {
      await undo(id)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const openLog = (
    <Button variant="outline" onClick={() => setView('audit')}>
      <ScrollText />
      {t('issues.history.openAudit')}
    </Button>
  )
  if (rows && !rows.length)
    return (
      <EmptyState icon={History} title={t('issues.history.none')} note={t('issues.history.empty')}>
        {openLog}
      </EmptyState>
    )
  return (
    <PageBody className="space-y-4">
      <div className="flex items-center gap-4">
        <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">{t('issues.history.hint')}</p>
        {openLog}
      </div>
      <Card className="divide-y divide-border/50">
        {(rows ?? []).map((row) => (
          <div key={row.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
            <IconTile icon={KIND_ICON[row.kind]} tone={row.undone ? 'quiet' : 'brand'} size="sm" />
            <div className="min-w-0 flex-1">
              <p className={cn('flex flex-wrap items-center gap-x-2 leading-5', row.undone && 'text-muted-foreground line-through')}>
                <span className="min-w-0">{quoteList(t, row.sources, 6)}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 font-semibold">{quoteList(t, [row.target])}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                {[t(`issues.kind.${row.kind}`), t('issues.cleanup.fields', { count: row.changed }), when.format(new Date(row.createdAt))].join(' · ')}
              </p>
            </div>
            {row.undone ? (
              <Badge>{t('issues.history.undone')}</Badge>
            ) : (
              <Button size="sm" variant="outline" busy={busy === row.id} onClick={() => setAsked(row)}>
                <Undo2 />
                {t('issues.history.undo')}
              </Button>
            )}
          </div>
        ))}
      </Card>

      <ConfirmDialog
        open={!!asked}
        onOpenChange={(open) => !open && setAsked(null)}
        title={t('issues.history.undoTitle')}
        confirmLabel={t('issues.history.undo')}
        destructive={false}
        onConfirm={() => asked && void takeBack(asked)}
      >
        <p>{t('issues.history.undoBody')}</p>
        {asked && (
          <p className="tm-card mt-3 px-3 py-2 text-[13px]">
            {quoteList(t, [asked.target])} → {quoteList(t, asked.sources, 6)}
          </p>
        )}
      </ConfirmDialog>
    </PageBody>
  )
}
