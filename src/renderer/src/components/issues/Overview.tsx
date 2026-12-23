import { useTranslation } from 'react-i18next'
import { CircleCheck, TriangleAlert, Users2, Wand2 } from 'lucide-react'
import type { ValueKind } from '@shared/types'
import { AvatarStack } from '@/components/common/AvatarStack'
import { PageBody } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { SectionCard } from '@/components/ui/card'
import { ListRow } from '@/components/ui/list-row'
import { cn, formatNumber, fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useIssues } from '@/store/useIssues'
import { KIND_ICON, VALUE_KINDS, byRule } from './issuesShared'

/** So many lines per card; the rest is one click away. */
const LINES = 7

/** What was found, and where to start. */
export function Overview({
  onRule,
  onKind,
  onSection
}: {
  /** Opens the contradictions of one kind, given its name. */
  onRule: (title: string) => void
  onKind: (kind: ValueKind) => void
  onSection: (section: 'anomalies' | 'duplicates') => void
}): JSX.Element {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const { issues, duplicates, spellings } = useIssues()

  const pairs = (duplicates ?? []).flatMap((pair) => {
    const a = peopleById.get(pair.aId)
    const b = peopleById.get(pair.bId)
    return a && b ? [{ ...pair, a, b }] : []
  })
  const openAll = (count: number, section: 'anomalies' | 'duplicates'): JSX.Element | false =>
    count > 0 && (
      <Button size="sm" variant="outline" onClick={() => onSection(section)}>
        {t('common.open')}
      </Button>
    )

  return (
    <PageBody className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
      <SectionCard
        icon={TriangleAlert}
        tone={issues?.some((i) => i.severity === 'high') ? 'danger' : 'time'}
        title={t('issues.nav.anomalies')}
        note={t('issues.overview.anomaliesBody')}
        aside={openAll(issues?.length ?? 0, 'anomalies')}
        bodyClassName="px-2 pb-2"
      >
        {byRule(issues ?? [])
          .slice(0, LINES)
          .map(({ rule, severity, issues: list }) => {
            const title = t(`issues.rules.${rule}`, { defaultValue: rule })
            return (
              <ListRow key={rule} onClick={() => onRule(title)}>
                <span className={cn('h-2 w-2 shrink-0 rounded-full', severity.dot)} />
                <span className="min-w-0 flex-1 truncate" title={title}>
                  {title}
                </span>
                <span className="tabular-nums text-muted-foreground">{formatNumber(list.length)}</span>
              </ListRow>
            )
          })}
        {issues?.length === 0 && <Fine>{t('issues.clean')}</Fine>}
      </SectionCard>

      <SectionCard
        icon={Users2}
        title={t('issues.nav.duplicates')}
        note={t('issues.overview.duplicatesBody')}
        aside={openAll(pairs.length, 'duplicates')}
        bodyClassName="px-2 pb-2"
      >
        {pairs.slice(0, LINES).map(({ a, b, score }) => (
          <ListRow key={a.id + b.id} onClick={() => onSection('duplicates')} className="py-1">
            <AvatarStack people={[a, b]} size="h-7 w-7" />
            <span className="min-w-0 flex-1 truncate">{fullName(a)}</span>
            <span className="tabular-nums text-muted-foreground">{score}%</span>
          </ListRow>
        ))}
        {duplicates?.length === 0 && <Fine>{t('issues.duplicatesNone')}</Fine>}
      </SectionCard>

      <SectionCard
        icon={Wand2}
        title={t('issues.nav.cleanup')}
        note={t('issues.overview.cleanupBody')}
        className="md:col-span-2 xl:col-span-1"
        bodyClassName="px-2 pb-2"
      >
        {VALUE_KINDS.map((kind) => {
          const Icon = KIND_ICON[kind]
          const count = spellings?.[kind]
          return (
            <ListRow key={kind} onClick={() => onKind(kind)}>
              <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{t(`issues.kind.${kind}`)}</span>
              {count ? (
                <span className="tabular-nums text-muted-foreground">{t('issues.overview.suggestions', { count })}</span>
              ) : (
                count === 0 && <CircleCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              )}
            </ListRow>
          )
        })}
      </SectionCard>
    </PageBody>
  )
}

const Fine = ({ children }: { children: React.ReactNode }): JSX.Element => (
  <p className="flex items-center gap-2.5 px-3 pb-3 pt-1.5 text-[13px] text-muted-foreground">
    <CircleCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
    {children}
  </p>
)
