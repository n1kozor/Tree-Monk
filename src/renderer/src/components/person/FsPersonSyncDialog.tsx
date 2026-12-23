import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, Loader2, LogIn, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { FsRemoval } from '@shared/types'
import { Button } from '@/components/ui/button'
import { Check } from '@/components/ui/check'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/notice'
import { useFsAccount } from '@/hooks/useFsAccount'
import { eventTypeName } from '@/lib/eventType'
import { formatNumber } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

type Answer = Awaited<ReturnType<typeof window.api.familysearch.syncPreview>>
type Preview = Exclude<Answer, { error: string }>

function Part({ title, children, ...rest }: { title: string; children: ReactNode; 'data-testid'?: string }): JSX.Element {
  return (
    <section className="space-y-2" {...rest}>
      <h3 className="text-[13px] font-semibold">{title}</h3>
      {children}
    </section>
  )
}

const LINES = 'divide-y divide-border/60 rounded-xl border border-border/60 text-[13px]'
const LINE = 'flex min-h-9 flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-1.5'

/**
 * Brings somebody up to date with FamilySearch, after showing what that means: what
 * changes in their record, what comes with it, and what was deleted over there. Of the
 * last, whatever is unticked stays here as the tree's own.
 */
export function FsPersonSyncDialog({
  personId,
  fid,
  onClose
}: {
  personId: string
  fid: string
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const { busy: signingIn, signIn } = useFsAccount()
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set())
  const [withRelatives, setWithRelatives] = useState(false)
  const [busy, setBusy] = useState(false)

  const ask = useCallback(() => {
    setAnswer(null)
    void window.api.familysearch.syncPreview(personId).then(setAnswer, () => setAnswer({ error: 'FAILED' }))
  }, [personId])
  useEffect(ask, [ask])

  const error = answer && 'error' in answer ? answer.error : null
  const preview: Preview | null = answer && !('error' in answer) ? answer : null
  const removed = preview?.removed ?? []
  const more = Object.entries(preview?.content ?? {}).filter(([, n]) => n.remote > n.local)
  const relatives = withRelatives ? preview?.newRelatives ?? [] : []
  const nothing = !preview?.fields.length && !removed.length && !more.length && !relatives.length

  const fieldName = (field: string): string => t(`fs.f_${field}`, { defaultValue: field })
  const removedName = ({ kind, label }: FsRemoval): string =>
    kind === 'field' ? fieldName(label ?? '') : kind === 'event' ? eventTypeName(t, label ?? '') : t(`fs.r_${kind}`)
  const keep = (key: string, keeping: boolean): void =>
    setKept((was) => new Set(keeping ? [...was, key] : [...was].filter((k) => k !== key)))

  const apply = async (): Promise<void> => {
    setBusy(true)
    try {
      const keys = removed.map((r) => r.key)
      const done = await window.api.familysearch.syncPerson(fid, {
        includeRelatives: withRelatives,
        removals: { remove: keys.filter((k) => !kept.has(k)), keep: keys.filter((k) => kept.has(k)) }
      })
      if ('needCreds' in done) toast.error(t('fs.signInFirst'))
      else if (!done.found) toast.error(t('fs.syncNotFound'))
      else {
        const count = done.addedRelatives?.length ?? 0
        toast.success(count ? t('fs.syncedWithRelatives', { count }) : t('fs.syncedChanged'), {
          description: done.removed ? t('fs.removedDone', { count: done.removed }) : undefined
        })
        const store = useAppStore.getState()
        store.setFsChange(personId, null)
        store.markFsScanSynced(personId)
        await store.refreshAll()
        store.bumpPersonSync()
        store.bumpSources()
      }
      onClose()
    } catch {
      toast.error(t('fs.diffFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader icon={RefreshCw} title={t('fs.pullTitle')} note={t('fs.pullIntro')} />
        {!answer ? (
          <p className="flex items-center justify-center gap-2 py-10 text-[13px] text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t('fs.diffLoading')}
          </p>
        ) : error ? (
          <Notice>
            <p>{t(error === 'NOT_SIGNED_IN' ? 'fs.signInFirst' : 'fs.diffFailed')}</p>
          </Notice>
        ) : (
          <div className="space-y-5">
            <Check
              data-testid="fs-sync-include-relatives"
              label={t('fs.includeRelatives')}
              note={t('fs.preserveRelationships')}
              checked={withRelatives}
              disabled={busy}
              onChange={setWithRelatives}
            />
            {nothing && <Notice kind="info">{t('fs.noChanges')}</Notice>}
            {!!preview?.fields.length && (
              <Part title={t('fs.secFields')}>
                <div className={LINES}>
                  {preview.fields.map(({ field, local, remote }) => (
                    <div key={field} className={LINE}>
                      <span className="w-32 shrink-0 text-muted-foreground">{fieldName(field)}</span>
                      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
                        <span className="text-muted-foreground line-through">{local ?? t('fs.empty')}</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span className="font-medium">{remote}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </Part>
            )}
            {relatives.length > 0 && (
              <Part title={t('fs.secRelatives')}>
                <div className={LINES}>
                  {relatives.map(({ fid, kind, name }) => (
                    <div key={`${kind}:${fid}`} className={LINE}>
                      <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
                      <span className="text-muted-foreground">{t(`fs.kind_${kind}`)}</span>
                    </div>
                  ))}
                </div>
              </Part>
            )}
            {more.length > 0 && (
              <Part title={t('fs.secContent')}>
                <div className={LINES}>
                  {more.map(([what, { local, remote }]) => (
                    <div key={what} className={LINE}>
                      <span className="flex-1">{t(`fs.c_${what}`)}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {formatNumber(local)} → <span className="font-medium text-foreground">{formatNumber(remote)}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </Part>
            )}
            {removed.length > 0 && (
              <Part title={t('fs.secRemoved')} data-testid="fs-sync-removed">
                <p className="text-xs leading-5 text-muted-foreground">{t('fs.removedHint')}</p>
                <div className="space-y-1">
                  {removed.map((r) => (
                    <Check
                      key={r.key}
                      label={
                        <>
                          <span className="text-muted-foreground">{removedName(r)}:</span> {r.text}
                        </>
                      }
                      checked={!kept.has(r.key)}
                      disabled={busy}
                      onChange={(remove) => keep(r.key, !remove)}
                    />
                  ))}
                </div>
              </Part>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          {error === 'NOT_SIGNED_IN' ? (
            <Button busy={signingIn} onClick={() => void signIn().then((ok) => ok && ask())}>
              <LogIn />
              {t('fs.signInNow')}
            </Button>
          ) : error ? (
            <Button onClick={ask}>{t('common.retry')}</Button>
          ) : (
            <Button busy={busy} disabled={!preview} onClick={() => void apply()}>
              {t('fs.applyPull')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
