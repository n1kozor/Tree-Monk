import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeftRight, FileDown, Route, Unlink } from 'lucide-react'
import { toast } from 'sonner'
import type { RelationshipPath } from '@shared/types'
import { EmptyState } from '@/components/common/EmptyState'
import { PersonField } from '@/components/common/PersonField'
import { Page, PageHeader, PageToolbar } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { computeBloodConnections, type BloodResult } from '@/lib/bloodConnections'
import { relationName } from '@/lib/kinship'
import { chainOf, chainThrough } from '@/lib/relationshipPath'
import { fullName, sentenceCase } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { PathDrawing } from './PathDrawing'
import { kinshipReport } from './report'

interface Found {
  from: string
  to: string
  /** The shortest line; null if there is none at all. */
  path: RelationshipPath | null
  /** Common ancestors: what a marriage, always the shortest line, would hide. */
  blood: BloodResult
}

/** How two people are related, in a word and as a drawing. */
export function RelationshipView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const { defaultRootId, families, peopleById, kinshipFrom, kinshipTo } = useAppStore()
  const [chosen, setFrom] = useState<string>()
  const [to, setTo] = useState<string>()
  const [found, setFound] = useState<Found | null>(null)
  /** Which of the common ancestors is shown; null is the shortest line. */
  const [through, setThrough] = useState<number | null>(null)
  const [exporting, setExporting] = useState(false)
  const from = chosen ?? defaultRootId ?? undefined

  // Asked on somebody's profile.
  useEffect(() => {
    if (!kinshipTo) return
    setFrom(kinshipFrom)
    setTo(kinshipTo)
    useAppStore.setState({ kinshipFrom: undefined, kinshipTo: undefined })
  }, [kinshipFrom, kinshipTo])

  useEffect(() => {
    setThrough(null)
    if (!from || !to || from === to) {
      setFound(null)
      return
    }
    let current = true
    void window.api.relationship.find(from, to).then((path) => {
      if (!current) return
      const blood = computeBloodConnections(from, to, families, new Set(peopleById.keys()))
      setFound({ from, to, path, blood })
    })
    return () => {
      current = false
    }
  }, [from, to, families, peopleById])

  const path = found?.path
  const connections = found?.blood.connections ?? []
  const chain = useMemo(() => {
    if (!found?.path) return null
    return through === null ? chainOf(found.path) : chainThrough(found.blood.connections[through])
  }, [found, through])
  const nameOf = (id: string): string => {
    const person = peopleById.get(id)
    return person ? fullName(person) : '—'
  }

  const exportPdf = async (): Promise<void> => {
    if (!path || !found) return
    setExporting(true)
    try {
      const saved = await window.api.dashboard.exportPdf(
        kinshipReport(t, peopleById, chainOf(path), connections),
        `${t('nav.kinship')} – ${nameOf(found.from)}, ${nameOf(found.to)}`
      )
      if (saved) toast.success(t('kinship.pdfDone', { path: saved.path }))
    } finally {
      setExporting(false)
    }
  }

  return (
    <Page>
      <PageHeader
        view="kinship"
        subtitle={t('kinship.subtitle')}
        actions={
          path && (
            <Button variant="outline" busy={exporting} onClick={() => void exportPdf()}>
              <FileDown />
              PDF
            </Button>
          )
        }
      />
      <PageToolbar>
        <div className="flex flex-wrap items-center gap-2.5">
          <PersonField value={from} onChange={setFrom} label={t('kinship.from')} />
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground"
            title={t('issues.swap')}
            disabled={!from || !to}
            onClick={() => {
              setFrom(to)
              setTo(from)
            }}
          >
            <ArrowLeftRight />
          </Button>
          <PersonField value={to} onChange={setTo} label={t('kinship.to')} />
          {path && (
            <p className="pl-1.5 text-sm">
              <span className="font-semibold">
                {sentenceCase(
                  relationName(t, path.relations, peopleById.get(found.to)?.sex ?? 'U'),
                  i18n.language
                )}
              </span>
              <span className="text-muted-foreground"> · {t('kinship.steps', { count: path.relations.length })}</span>
            </p>
          )}
        </div>
        {/* A single one that is the shortest line anyway needs no choice. */}
        {(connections.length > 1 || (connections.length > 0 && path?.relations.includes('spouse'))) && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip chosen={through === null} onClick={() => setThrough(null)}>
              {t('kinship.bloodShortest')}
            </Chip>
            {connections.map(({ ids, genA, genB }, i) => (
              <Chip key={ids.join()} chosen={through === i} title={t('kinship.bloodChipHint')} onClick={() => setThrough(i)}>
                <span className="truncate">{ids.map(nameOf).join(' & ')}</span>
                <span className="shrink-0 font-normal tabular-nums opacity-75">
                  {genA}↑ {genB}↑
                </span>
              </Chip>
            ))}
            {found?.blood.truncated && (
              <span className="text-xs text-muted-foreground">{t('kinship.bloodTruncated')}</span>
            )}
          </div>
        )}
      </PageToolbar>

      {chain ? (
        <div className="min-h-0 flex-1">
          <PathDrawing chain={chain} />
        </div>
      ) : !from || !to || from === to ? (
        <EmptyState icon={Route} title={t(from && from === to ? 'kinship.same' : 'kinship.introTitle')} note={t('kinship.intro')} />
      ) : (
        found && <EmptyState icon={Unlink} title={t('kinship.none')} note={t('kinship.noneNote')} />
      )}
    </Page>
  )
}
