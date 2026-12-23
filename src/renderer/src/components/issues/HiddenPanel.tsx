import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { EyeOff, RotateCcw, TriangleAlert, Users2, Wand2, type LucideIcon } from 'lucide-react'
import type { HiddenIssues } from '@shared/types'
import { AvatarStack } from '@/components/common/AvatarStack'
import { EmptyState } from '@/components/common/EmptyState'
import { PageBody } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { SectionCard } from '@/components/ui/card'
import { formatNumber, fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { KIND_ICON } from './issuesShared'

type Kind = 'anomaly' | 'nameGroup' | 'merge'

/** What the user silenced, to be brought back one by one. */
export function HiddenPanel({
  hidden,
  onRestore
}: {
  hidden: HiddenIssues | null
  onRestore: (kind: Kind, key: string) => void
}): JSX.Element {
  const { t } = useTranslation()
  if (!hidden) return <PageBody>{null}</PageBody>
  const { anomalies, nameGroups, merges } = hidden
  if (!anomalies.length && !nameGroups.length && !merges.length)
    return <EmptyState icon={EyeOff} title={t('issues.nav.hidden')} note={t('issues.hiddenEmpty')} />

  const row = (kind: Kind, key: string, children: ReactNode): JSX.Element => (
    <div key={key} className="flex items-center gap-3 rounded-lg py-1 pl-3 pr-1 text-[13px] hover:bg-foreground/[0.04]">
      {children}
      <Button size="sm" variant="ghost" className="ml-auto text-muted-foreground" onClick={() => onRestore(kind, key)}>
        <RotateCcw />
        {t('issues.restore')}
      </Button>
    </div>
  )
  const section = (icon: LucideIcon, title: string, rows: JSX.Element[]): JSX.Element | false =>
    rows.length > 0 && (
      <SectionCard
        icon={icon}
        tone="quiet"
        title={title}
        aside={<span className="text-[13px] tabular-nums text-muted-foreground">{formatNumber(rows.length)}</span>}
        bodyClassName="px-2 pb-2"
      >
        {rows}
      </SectionCard>
    )

  return (
    <PageBody className="space-y-4">
      {section(
        TriangleAlert,
        t('issues.hiddenAnomalies'),
        anomalies.map(({ key, rule, people }) =>
          row(
            'anomaly',
            key,
            <>
              <People people={people} />
              <span className="min-w-0 truncate text-muted-foreground">
                {t(`issues.rules.${rule}`, { defaultValue: rule })}
              </span>
            </>
          )
        )
      )}
      {section(
        Users2,
        t('issues.hiddenMerges'),
        merges.map(({ key, people }) => row('merge', key, <People people={people} />))
      )}
      {section(
        Wand2,
        t('issues.hiddenValueGroups'),
        nameGroups.map(({ key, kind, variants }) => {
          const Icon = KIND_ICON[kind]
          return row(
            'nameGroup',
            key,
            <>
              <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 truncate">{variants.join(' · ')}</span>
              <span className="shrink-0 text-muted-foreground">{t(`issues.kind.${kind}`)}</span>
            </>
          )
        })
      )}
    </PageBody>
  )
}

function People({ people }: { people: { id: string; name: string }[] }): JSX.Element {
  const peopleById = useAppStore((s) => s.peopleById)
  const selectPerson = useAppStore((s) => s.selectPerson)
  return (
    <>
      <AvatarStack people={people.flatMap(({ id }) => peopleById.get(id) ?? [])} size="h-7 w-7" />
      <span className="flex min-w-0 flex-wrap gap-x-2">
        {people.map(({ id, name }) => {
          const person = peopleById.get(id)
          return (
            <button
              key={id}
              type="button"
              onClick={() => selectPerson(id)}
              className="rounded font-medium hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {person ? fullName(person) : name}
            </button>
          )
        })}
      </span>
    </>
  )
}
