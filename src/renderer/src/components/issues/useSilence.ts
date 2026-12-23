import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { DuplicateCandidate, SanityIssue } from '@shared/types'
import { useIssues } from '@/store/useIssues'

/** Hides findings that are none. The message about it offers to bring them back; later
 *  on they wait on the Hidden tab. */
export function useSilence(): {
  issue: (issue: SanityIssue) => Promise<void>
  pair: (pair: DuplicateCandidate) => Promise<void>
} {
  const { t, i18n } = useTranslation()
  const { scan, dropIssue, dropDuplicate } = useIssues()

  const say = useCallback(
    (kind: 'anomaly' | 'merge', key: string) =>
      toast.success(t('issues.groupHidden'), {
        duration: 8000,
        action: {
          label: t('common.undo'),
          onClick: () => void window.api.sanity.restore(kind, key).then(() => scan(i18n.language))
        }
      }),
    [scan, t, i18n.language]
  )

  return {
    issue: async (issue) => {
      if (!issue.key) return
      await window.api.sanity.dismiss(issue.key)
      dropIssue(issue)
      say('anomaly', issue.key)
    },
    pair: async (pair) => {
      await window.api.duplicates.dismiss(pair.aId, pair.bId)
      dropDuplicate(pair)
      say('merge', [pair.aId, pair.bId].sort().join('|'))
    }
  }
}
