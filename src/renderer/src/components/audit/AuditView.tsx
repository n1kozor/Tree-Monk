import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { History, Search } from 'lucide-react'
import { toast } from 'sonner'
import type { AuditEntry, AuditFilter, AuditImpact, AuditPage } from '@shared/types'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { EmptyState } from '@/components/common/EmptyState'
import { Page, PageBody, PageHeader, PageToolbar, SearchField } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { Card, CardBody } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import { Notice } from '@/components/ui/notice'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import { sentenceCase } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { AuditEntryRow, timeOf } from './AuditEntryRow'

const ENTITIES = [
  'person', 'alias', 'occupation', 'event', 'family', 'family_child',
  'source', 'citation', 'document', 'person_document', 'note', 'merge'
]
const NO_FILTER = { search: '', entity: '', action: '' as const }
const PAGE = 100

/** The history the filter lets through, the latest first, as far as `limit`. */
function useHistory(filter: AuditFilter, limit: number): [AuditPage | null, (seq: number) => void] {
  const people = useAppStore((s) => s.people)
  const families = useAppStore((s) => s.families)
  const documents = useAppStore((s) => s.documents)
  const [page, setPage] = useState<AuditPage | null>(null)
  const wanted = useRef(limit)
  wanted.current = limit

  // From the top: for another filter, and after every change made meanwhile.
  useEffect(() => {
    let stale = false
    const timer = setTimeout(async () => {
      const fresh = await window.api.audit.query({ ...filter, limit: wanted.current })
      if (!stale) setPage(fresh)
    }, 150)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [filter, people, families, documents])

  useEffect(() => {
    if (!page?.hasMore || page.entries.length >= limit) return
    let stale = false
    void window.api.audit
      .query({ ...filter, limit: PAGE, beforeSeq: page.entries[page.entries.length - 1].seq })
      .then((next) => {
        if (!stale) setPage({ ...next, entries: [...page.entries, ...next.entries] })
      })
    return () => {
      stale = true
    }
  }, [filter, limit, page])

  const markUndone = (seq: number): void =>
    setPage((p) => p && { ...p, entries: p.entries.map((e) => (e.seq === seq ? { ...e, undone: true } : e)) })
  return [page, markUndone]
}

/** The entries by the day they were made on. */
function byDay(entries: AuditEntry[]): { day: Date; entries: AuditEntry[] }[] {
  const days: { day: Date; entries: AuditEntry[] }[] = []
  for (const entry of entries) {
    const day = timeOf(entry)
    const last = days[days.length - 1]
    if (last?.day.toDateString() === day.toDateString()) last.entries.push(entry)
    else days.push({ day, entries: [entry] })
  }
  return days
}

/** Every change made to the tree, and the way back. */
export function AuditView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const refreshAll = useAppStore((s) => s.refreshAll)
  const [filter, setFilter] = useState<Required<Pick<AuditFilter, 'search' | 'entity' | 'action'>>>(NO_FILTER)
  const change = (part: Partial<typeof filter>): void => setFilter((f) => ({ ...f, ...part }))
  const [total, setTotal] = useState(0)
  const { limit, sentinelRef, scrollerRef } = useGrowingLimit(total, JSON.stringify(filter), PAGE)
  const [page, markUndone] = useHistory(filter, limit)
  useEffect(() => setTotal(page?.total ?? 0), [page])
  const [asking, setAsking] = useState<{ entry: AuditEntry; impact: AuditImpact } | null>(null)

  const days = useMemo(() => byDay(page?.entries ?? []), [page])
  const dayName = (day: Date): string => {
    const ago = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(day).setHours(0, 0, 0, 0)) / 86_400_000)
    const date = day.toLocaleDateString(i18n.language, { dateStyle: ago < 2 ? 'long' : 'full' })
    if (ago > 1) return date
    const near = new Intl.RelativeTimeFormat(i18n.language, { numeric: 'auto' }).format(-ago, 'day')
    return `${sentenceCase(near, i18n.language)}, ${date}`
  }

  const undo = async ({ seq }: AuditEntry): Promise<void> => {
    const { ok, error } = await window.api.audit.revert(seq)
    if (!ok) {
      toast.error(t('audit.revertFailed', { error: error ?? '' }))
      return
    }
    markUndone(seq)
    toast.success(t('audit.undoneToast'))
    await refreshAll()
  }

  const filtered = !!(filter.search || filter.entity || filter.action)
  const refName = (ref: string): string =>
    t(ref === 'husband' || ref === 'wife' ? `audit.field.${ref}_id` : `audit.entity.${ref}`)
  const warnings = asking
    ? [
        asking.impact.laterEdits > 0 && t('audit.warn.laterEdits', { count: asking.impact.laterEdits }),
        asking.impact.cascadeCount > 0 && t('audit.warn.cascade', { count: asking.impact.cascadeCount }),
        asking.impact.missingRefs.length > 0 &&
          t('audit.warn.missingRefs', { refs: asking.impact.missingRefs.map(refName).join(', ') })
      ].filter(Boolean)
    : []

  return (
    <Page>
      <PageHeader view="audit" subtitle={page?.total ? t('audit.count', { count: page.total }) : t('audit.subtitle')} />
      <PageToolbar className="flex flex-wrap items-center gap-2.5 space-y-0">
        <SearchField
          data-testid="audit-search"
          value={filter.search}
          onChange={(search) => change({ search })}
          placeholder={t('audit.search')}
          className="min-w-44 max-w-xs flex-1"
        />
        <Segmented
          value={filter.action}
          onChange={(action) => change({ action })}
          options={(['', 'create', 'update', 'delete'] as const).map((value) => ({
            value,
            label: t(value ? `audit.action.${value}` : 'audit.all')
          }))}
        />
        <Select
          align="end"
          className="ml-auto"
          label={t('audit.kindOfData')}
          value={filter.entity}
          onChange={(entity) => change({ entity })}
          options={['', ...ENTITIES].map((value) => ({
            value,
            label: t(value ? `audit.entity.${value}` : 'audit.anyData')
          }))}
        />
      </PageToolbar>

      {days.length > 0 && (
        <PageBody ref={scrollerRef} className="space-y-4">
          {days.map(({ day, entries }) => (
            <Card key={day.toDateString()}>
              <h2 className="px-5 pb-1.5 pt-4 text-sm font-semibold">{dayName(day)}</h2>
              <CardBody className="px-2 pb-2">
                <ol>
                  {entries.map((entry) => (
                    <AuditEntryRow
                      key={entry.seq}
                      entry={entry}
                      onUndo={async () => setAsking({ entry, impact: await window.api.audit.impact(entry.seq) })}
                    />
                  ))}
                </ol>
              </CardBody>
            </Card>
          ))}
          {page?.hasMore && <div ref={sentinelRef} className="h-16" />}
        </PageBody>
      )}
      {page?.entries.length === 0 &&
        (filtered ? (
          <EmptyState icon={Search} title={t('audit.noMatches')}>
            <Button variant="outline" onClick={() => setFilter(NO_FILTER)}>
              {t('people.clear')}
            </Button>
          </EmptyState>
        ) : (
          <EmptyState icon={History} title={t('audit.empty')} note={t('audit.emptyNote')} />
        ))}

      <FadeOut>
        {asking && (
          <ConfirmDialog
            open
            onOpenChange={(open) => !open && setAsking(null)}
            title={t('audit.confirmTitle')}
            confirmLabel={t('audit.undo')}
            destructive={warnings.length > 0}
            onConfirm={() => void undo(asking.entry)}
          >
            <div className="space-y-3">
              <p>{t('audit.confirmBody')}</p>
              {warnings.map((warning) => (
                <Notice key={String(warning)}>{warning}</Notice>
              ))}
            </div>
          </ConfirmDialog>
        )}
      </FadeOut>
    </Page>
  )
}
