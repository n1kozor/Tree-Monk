import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CircleCheck, FileDown, GitMerge, UserRoundX } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState } from '@/components/common/EmptyState'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { PersonField } from '@/components/common/PersonField'
import { Page, PageFill, PageHeader, PageToolbar } from '@/components/layout/Page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ListRow } from '@/components/ui/list-row'
import { Notice } from '@/components/ui/notice'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import { buildBirthParents, computePedigreeCollapse } from '@/lib/pedigreeCollapse'
import { cn, formatNumber, fullName, lifeYears } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { LinesDrawing } from './LinesDrawing'
import { collapseReport } from './report'

/** Ancestors who stand in several places of somebody's pedigree, because relatives
 *  married each other. */
export function CollapseView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const { families, peopleById, defaultRootId } = useAppStore()
  const [chosen, setRoot] = useState<string>()
  const [ancestorId, setAncestor] = useState<string>()
  const [exporting, setExporting] = useState(false)
  const rootId = [chosen, defaultRootId].find((id) => id && peopleById.has(id)) ?? undefined

  const { parents, result } = useMemo(() => {
    const everybody = new Set(peopleById.keys())
    const links = buildBirthParents(families, everybody)
    return { parents: links, result: rootId ? computePedigreeCollapse(rootId, everybody, links) : null }
  }, [families, peopleById, rootId])

  const collapsed = result?.collapsed ?? []
  const ancestor = collapsed.find((c) => c.personId === ancestorId) ?? collapsed[0]
  const { limit, sentinelRef, scrollerRef } = useGrowingLimit(collapsed.length, rootId ?? '')
  const facts = result
    ? [
        { label: t('collapse.generations'), value: formatNumber(result.generations) },
        { label: t('collapse.positions'), value: formatNumber(result.positions) },
        { label: t('collapse.distinct'), value: formatNumber(result.distinct) },
        {
          label: t('collapse.implex'),
          value: (result.implexPct / 100).toLocaleString(i18n.language, { style: 'percent', maximumFractionDigits: 1 })
        }
      ]
    : []

  const exportPdf = async (): Promise<void> => {
    if (!result) return
    setExporting(true)
    try {
      const html = collapseReport(t, peopleById, parents, result, facts, ancestor)
      const saved = await window.api.dashboard.exportPdf(
        html,
        `${t('nav.collapse')} – ${fullName(peopleById.get(result.rootId)!)}`
      )
      if (saved) toast.success(t('collapse.pdfDone', { path: saved.path }))
    } finally {
      setExporting(false)
    }
  }

  return (
    <Page>
      <PageHeader
        view="collapse"
        subtitle={ancestor ? t('collapse.found', { count: collapsed.length }) : t('collapse.subtitle')}
        actions={
          ancestor && (
            <Button variant="outline" busy={exporting} onClick={() => void exportPdf()}>
              <FileDown />
              PDF
            </Button>
          )
        }
      />
      <PageToolbar className="flex flex-wrap items-center gap-x-6 gap-y-2.5 space-y-0">
        <PersonField value={rootId} onChange={setRoot} label={t('collapse.pickPerson')} />
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
          {facts.map(({ label, value }) => (
            <div key={label} className="flex gap-1.5">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </PageToolbar>

      {!result ? (
        <EmptyState icon={GitMerge} title={t('collapse.pickPerson')} note={t('collapse.hint')} />
      ) : !ancestor ? (
        result.positions ? (
          <EmptyState icon={CircleCheck} title={t('collapse.none')} note={t('collapse.noneNote')} />
        ) : (
          <EmptyState icon={UserRoundX} title={t('collapse.noAncestors')} />
        )
      ) : (
        <PageFill className="flex-row gap-5 pb-0">
          <div className="flex w-72 shrink-0 flex-col gap-3 pb-5">
            {result.truncated && <Notice>{t('collapse.truncated')}</Notice>}
            <Card className="flex min-h-0 flex-col overflow-hidden">
              <div ref={scrollerRef} className="min-h-0 overflow-y-auto p-1.5">
                {collapsed.slice(0, limit).map(({ personId, count }) => {
                  const person = peopleById.get(personId)!
                  const on = personId === ancestor.personId
                  return (
                    <ListRow
                      key={personId}
                      aria-pressed={on}
                      onClick={() => setAncestor(personId)}
                      className={cn('gap-2.5 px-2.5', on && 'tm-chosen hover:bg-primary/[0.14]')}
                    >
                      <PersonAvatar personId={personId} name={fullName(person)} sex={person.sex} className="h-8 w-8 shrink-0" />
                      <span className="min-w-0 flex-1 leading-[1.125rem]">
                        <span className="block truncate font-medium">{fullName(person)}</span>
                        <span className="block text-xs tabular-nums text-muted-foreground">{lifeYears(person)}</span>
                      </span>
                      <Badge tone={on ? 'brand' : 'quiet'}>×{count}</Badge>
                    </ListRow>
                  )
                })}
                {limit < collapsed.length && <div ref={sentinelRef} className="h-12" />}
              </div>
            </Card>
          </div>
          <div className="min-w-0 flex-1">
            <LinesDrawing rootId={result.rootId} ancestor={ancestor} parents={parents} />
          </div>
        </PageFill>
      )}
    </Page>
  )
}
