import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Notice } from '@/components/ui/notice'
import { useIssues } from '@/store/useIssues'
import { IssueText } from './IssueText'

/** On a person's page: what the scan of the tree found wrong about them. */
export function PersonIssues({ personId, className }: { personId: string; className?: string }): JSX.Element | null {
  const { t } = useTranslation()
  const all = useIssues((s) => s.issues)
  const issues = useMemo(() => all?.filter((i) => i.people.some((p) => p.id === personId)) ?? [], [all, personId])
  if (!issues.length) return null
  return (
    <Notice className={className}>
      <p className="font-semibold">{t('person.anomaliesTitle', { count: issues.length })}</p>
      {issues.map((issue) => (
        <p key={issue.id}>
          {t(`issues.rules.${issue.rule}`, { defaultValue: issue.rule })}: <IssueText issue={issue} />
        </p>
      ))}
    </Notice>
  )
}
