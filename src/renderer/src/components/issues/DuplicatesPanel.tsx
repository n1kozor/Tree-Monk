import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { CalendarDays, CircleCheck, GitMerge, Heart, MapPin, Users, type LucideIcon } from 'lucide-react'
import type { DuplicateCandidate, Family, Person } from '@shared/types'
import { EmptyState } from '@/components/common/EmptyState'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { PageBody } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import { cn, fullName, lifeYears } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useIssues } from '@/store/useIssues'
import { MergeDialog } from './MergeDialog'
import { useSilence } from './useSilence'

/** What tells two people of the same name apart. */
interface Facts {
  years: string
  place: string
  parents: string
  spouses: string
}

const FACTS: readonly { of: keyof Facts; icon: LucideIcon }[] = [
  { of: 'years', icon: CalendarDays },
  { of: 'place', icon: MapPin },
  { of: 'parents', icon: Users },
  { of: 'spouses', icon: Heart }
]

function useFacts(): (person: Person) => Facts {
  const families = useAppStore((s) => s.families)
  const peopleById = useAppStore((s) => s.peopleById)
  return useMemo(() => {
    const childOf = new Map<string, Family>()
    const spouseIn = new Map<string, Family[]>()
    for (const family of families) {
      for (const child of family.childIds) childOf.set(child, family)
      for (const id of [family.husbandId, family.wifeId])
        if (id) spouseIn.set(id, [...(spouseIn.get(id) ?? []), family])
    }
    const names = (ids: (string | null | undefined)[]): string =>
      ids
        .flatMap((id) => (id && peopleById.get(id)) || [])
        .map(fullName)
        .join(', ')
    return (person) => {
      const birth = childOf.get(person.id)
      return {
        years: lifeYears(person),
        place: person.birthPlace?.split(',')[0].trim() ?? '',
        parents: names([birth?.husbandId, birth?.wifeId]),
        spouses: names((spouseIn.get(person.id) ?? []).map((f) => (f.husbandId === person.id ? f.wifeId : f.husbandId)))
      }
    }
  }, [families, peopleById])
}

/** People who may have been entered twice, next to each other. */
export function DuplicatesPanel(): JSX.Element {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const refreshAll = useAppStore((s) => s.refreshAll)
  const duplicates = useIssues((s) => s.duplicates)
  const silence = useSilence()
  const factsOf = useFacts()
  const [toMerge, setToMerge] = useState<DuplicateCandidate | null>(null)

  const pairs = (duplicates ?? []).filter((d) => peopleById.has(d.aId) && peopleById.has(d.bId))
  const { limit, sentinelRef } = useGrowingLimit(pairs.length, 'pairs', 40)

  if (duplicates && !pairs.length) return <EmptyState icon={CircleCheck} title={t('issues.duplicatesNone')} />

  return (
    <PageBody className="grid gap-4 xl:grid-cols-2">
      {pairs.slice(0, limit).map((pair) => {
        const people = [peopleById.get(pair.aId)!, peopleById.get(pair.bId)!]
        const facts = people.map(factsOf)
        return (
          <Card key={pair.aId + pair.bId} className="flex flex-col">
            <div className="grid flex-1 grid-cols-2 gap-2 p-2">
              {people.map((person, i) => (
                <Side key={person.id} person={person} facts={facts[i]} other={facts[1 - i]} />
              ))}
            </div>
            <div className="flex items-center gap-2 border-t border-border/50 py-2 pl-5 pr-3 text-[13px]">
              <span className="font-semibold tabular-nums">{pair.score}%</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {pair.reasons.map((r) => t(`issues.reason.${r}`, { defaultValue: r })).join(' · ')}
              </span>
              <Button
                size="sm"
                variant="ghost"
                className="text-muted-foreground"
                onClick={() => void silence.pair(pair)}
              >
                {t('issues.notDuplicate')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setToMerge(pair)}>
                <GitMerge />
                {t('issues.merge')}
              </Button>
            </div>
          </Card>
        )
      })}
      {limit < pairs.length && <div ref={sentinelRef} className="h-16" />}

      <FadeOut>
        {toMerge && (
          <MergeDialog
            pair={toMerge}
            onClose={() => setToMerge(null)}
            onMerged={async (auditSeq) => {
              toast.success(t('issues.merged'), {
                duration: 8000,
                action: {
                  label: t('audit.undo'),
                  onClick: () => void window.api.audit.revert(auditSeq).then(refreshAll)
                }
              })
              await refreshAll()
            }}
          />
        )}
      </FadeOut>
    </PageBody>
  )
}

/** One of the two; what is different about them stands out. */
function Side({ person, facts, other }: { person: Person; facts: Facts; other: Facts }): JSX.Element {
  const selectPerson = useAppStore((s) => s.selectPerson)
  return (
    <button
      type="button"
      onClick={() => selectPerson(person.id)}
      className="flex min-w-0 flex-col gap-1 rounded-xl p-3 text-left text-[13px] leading-5 transition-colors hover:bg-foreground/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="mb-1 flex w-full items-center gap-2.5">
        <PersonAvatar personId={person.id} name={fullName(person)} sex={person.sex} className="h-9 w-9 shrink-0" />
        <span className="line-clamp-2 min-w-0 text-sm font-semibold">{fullName(person)}</span>
      </span>
      {FACTS.map(
        ({ of, icon: Icon }) =>
          facts[of] && (
            <span
              key={of}
              className={cn(
                'flex w-full items-start gap-2',
                facts[of] === other[of] ? 'text-muted-foreground' : 'font-medium text-amber-700 dark:text-amber-400'
              )}
            >
              <Icon className="mt-[3px] h-3.5 w-3.5 shrink-0" />
              <span className="line-clamp-2 min-w-0">{facts[of]}</span>
            </span>
          )
      )}
    </button>
  )
}
