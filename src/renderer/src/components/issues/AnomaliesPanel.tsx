import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeftRight,
  ArrowRight,
  Bird,
  ChevronRight,
  CircleCheck,
  EyeOff,
  Search,
  TriangleAlert,
  type LucideIcon
} from 'lucide-react'
import type { SanityFix, SanityIssue, SanitySeverity } from '@shared/types'
import { AvatarStack } from '@/components/common/AvatarStack'
import { EmptyState } from '@/components/common/EmptyState'
import { PageBody, PageToolbar, SearchField } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import { IconTile } from '@/components/ui/icon-tile'
import { Segmented } from '@/components/ui/segmented'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import { swapRoles } from '@/lib/familyEdits'
import { norm } from '@/lib/nameMatch'
import { cn, formatNumber } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useIssues } from '@/store/useIssues'
import { IssueText, issueText } from './IssueText'
import { MarkDeceasedDialog, type MarkDeceased } from './MarkDeceasedDialog'
import { SEVERITIES, byRule, type RuleGroup } from './issuesShared'
import { useSilence } from './useSilence'

/** A kind of issue with at most this many entries is unfolded at first. */
const AUTO_OPEN = 8

const FIX_ICON: Record<SanityFix['kind'], LucideIcon> = {
  swapParents: ArrowLeftRight,
  moveParentSlot: ArrowRight,
  markDeceased: Bird
}

/** Dates, ages and roles that cannot be right, by what is wrong with them. */
export function AnomaliesPanel({
  query,
  onQuery
}: {
  query: string
  onQuery: (query: string) => void
}): JSX.Element {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const families = useAppStore((s) => s.families)
  const refreshAll = useAppStore((s) => s.refreshAll)
  const { issues, dropIssue } = useIssues()

  const [severity, setSeverity] = useState<SanitySeverity | 'all'>('all')
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  const [toMark, setToMark] = useState<{ issue: SanityIssue; fix: MarkDeceased } | null>(null)
  const silence = useSilence()

  const ruleName = (rule: string): string => t(`issues.rules.${rule}`, { defaultValue: rule })
  const found = useMemo(() => {
    const words = norm(query)
    if (!words) return issues ?? []
    return (issues ?? []).filter((i) =>
      norm(`${t(`issues.rules.${i.rule}`)} ${issueText(t, peopleById, i)}`).includes(words)
    )
  }, [issues, query, peopleById, t])
  const groups = byRule(found.filter((i) => severity === 'all' || i.severity === severity))

  const fix = async (issue: SanityIssue, how: SanityFix): Promise<void> => {
    if (how.kind === 'markDeceased') {
      setToMark({ issue, fix: how })
      return
    }
    // Somebody alone in the wrong place changes places with nobody.
    const family = families.find((f) => f.id === how.familyId)
    if (!family) return
    dropIssue(issue)
    await swapRoles(family)
  }

  if (issues && !issues.length) return <EmptyState icon={CircleCheck} title={t('issues.clean')} />

  return (
    <>
      <PageToolbar className="pt-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <SearchField
            value={query}
            onChange={onQuery}
            placeholder={t('issues.anomalies.search')}
            className="min-w-44 flex-1"
          />
          <Segmented
            value={severity}
            onChange={setSeverity}
            options={[
              { value: 'all' as const, label: t('issues.sev.all'), count: found.length },
              ...SEVERITIES.map(({ id, dot }) => ({
                value: id,
                label: t(`issues.sev.${id}`),
                icon: <span className={cn('h-2 w-2 rounded-full', dot)} />,
                count: found.filter((i) => i.severity === id).length
              }))
            ]}
          />
        </div>
      </PageToolbar>

      {issues && !groups.length ? (
        <EmptyState icon={Search} title={t('issues.anomalies.noMatch')}>
          <Button
            variant="outline"
            onClick={() => {
              onQuery('')
              setSeverity('all')
            }}
          >
            {t('people.clear')}
          </Button>
        </EmptyState>
      ) : (
        <PageBody className="space-y-3">
          {groups.map((group) => (
            <Rule
              key={group.rule}
              group={group}
              title={ruleName(group.rule)}
              open={!(folded[group.rule] ?? (group.issues.length > AUTO_OPEN && groups.length > 1))}
              onOpenChange={(open) => setFolded((all) => ({ ...all, [group.rule]: !open }))}
              onFix={(issue, how) => void fix(issue, how)}
              onHide={(issue) => void silence.issue(issue)}
            />
          ))}
        </PageBody>
      )}

      <FadeOut>
        {toMark && (
          <MarkDeceasedDialog
            fix={toMark.fix}
            onClose={() => setToMark(null)}
            onDone={() => {
              dropIssue(toMark.issue)
              return refreshAll()
            }}
          />
        )}
      </FadeOut>
    </>
  )
}

function Rule({
  group: { rule, issues, severity },
  title,
  open,
  onOpenChange,
  onFix,
  onHide
}: {
  group: RuleGroup
  title: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onFix: (issue: SanityIssue, fix: SanityFix) => void
  onHide: (issue: SanityIssue) => void
}): JSX.Element {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const { limit, sentinelRef } = useGrowingLimit(issues.length, rule, 60)
  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
        className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-foreground/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <IconTile icon={TriangleAlert} tone={severity.tone} size="sm" />
        <span className="min-w-0 truncate text-sm font-semibold">{title}</span>
        <span className="flex-1 text-[13px] tabular-nums text-muted-foreground">{formatNumber(issues.length)}</span>
        <ChevronRight className={cn('h-4 w-4 text-muted-foreground transition-transform', open && 'rotate-90')} />
      </button>
      {open && (
        <div>
          {issues.slice(0, limit).map((issue) => (
            <div
              key={issue.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border/50 py-1.5 pl-4 pr-2.5 text-[13px]"
            >
              <span className="w-11">
                <AvatarStack people={issue.people.flatMap(({ id }) => peopleById.get(id) ?? [])} size="h-7 w-7" />
              </span>
              <span className="min-w-64 flex-1">
                <IssueText issue={issue} />
              </span>
              {issue.fixes?.map((fix) => {
                const Icon = FIX_ICON[fix.kind]
                return (
                  <Button key={fix.kind} size="sm" variant="outline" onClick={() => onFix(issue, fix)}>
                    <Icon />
                    {t(`issues.fix.${fix.kind}`)}
                  </Button>
                )
              })}
              <Button
                size="sm"
                variant="ghost"
                title={t('issues.dismissHint')}
                onClick={() => onHide(issue)}
                className="text-muted-foreground"
              >
                <EyeOff />
                {t('issues.dismiss')}
              </Button>
            </div>
          ))}
          {limit < issues.length && <div ref={sentinelRef} className="h-12" />}
        </div>
      )}
    </Card>
  )
}
