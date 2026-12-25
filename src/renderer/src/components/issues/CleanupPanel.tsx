import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ListChecks, Wand2 } from 'lucide-react'
import type { ValueKind } from '@shared/types'
import { PageToolbar } from '@/components/layout/Page'
import { Segmented } from '@/components/ui/segmented'
import { useIssues } from '@/store/useIssues'
import { AllValues } from './AllValues'
import { Suggestions } from './Suggestions'
import { KIND_ICON, VALUE_KINDS } from './issuesShared'

/**
 * The same thing written in several ways, one kind of value at a time: either the
 * groups the program noticed, or every value there is, to unify by hand.
 */
export function CleanupPanel({ kind, onKind }: { kind: ValueKind; onKind: (kind: ValueKind) => void }): JSX.Element {
  const { t } = useTranslation()
  const spellings = useIssues((s) => s.spellings)
  const [all, setAll] = useState(false)
  return (
    <>
      <PageToolbar className="pt-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Segmented
            value={kind}
            onChange={onKind}
            options={VALUE_KINDS.map((value) => {
              const Icon = KIND_ICON[value]
              return {
                value,
                label: t(`issues.kind.${value}`),
                icon: <Icon className="h-3.5 w-3.5" />,
                count: spellings?.[value] || undefined,
                testId: `cleanup-kind-${value}`
              }
            })}
          />
          <Segmented
            className="ml-auto"
            value={all ? 'all' : 'suggest'}
            onChange={(mode) => setAll(mode === 'all')}
            options={[
              { value: 'suggest', label: t('issues.cleanup.modeSuggest'), icon: <Wand2 className="h-3.5 w-3.5" /> },
              { value: 'all', label: t('issues.cleanup.modeAll'), icon: <ListChecks className="h-3.5 w-3.5" /> }
            ]}
          />
        </div>
        <p className="text-xs text-muted-foreground">{t(`issues.kindHint.${kind}`)}</p>
      </PageToolbar>
      {all ? <AllValues key={kind} kind={kind} /> : <Suggestions key={kind} kind={kind} onShowAll={() => setAll(true)} />}
    </>
  )
}
