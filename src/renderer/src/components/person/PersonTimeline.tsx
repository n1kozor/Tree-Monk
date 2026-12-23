import { useMemo, useState } from 'react'
import { Baby, Briefcase, ChevronDown, Globe2, History, Shield, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ageAt, dateSortKey } from '@shared/dates'
import type { EventRecord, Occupation, Person } from '@shared/types'
import { EventDot } from '@/components/common/EventDot'
import { Button } from '@/components/ui/button'
import { SectionCard } from '@/components/ui/card'
import { useDateFormat, usePeriodFormat } from '@/hooks/useDateFormat'
import { usePersonData } from '@/hooks/usePersonData'
import { EVENTS } from '@/lib/eventLook'
import { eventTypeName } from '@/lib/eventType'
import { cn, fullName, yearOf } from '@/lib/utils'
import { worldEventsInRange, worldEventTitle, worldEventYears } from '@/lib/worldEvents'
import { useAppStore } from '@/store/useAppStore'

const LOOKS = {
  ...EVENTS,
  child: { icon: Baby, color: '#14b8a6' },
  occupation: { icon: Briefcase, color: '#6366f1' },
  military: { icon: Shield, color: '#78716c' },
  world: { icon: Globe2, color: '#60a5fa' }
} satisfies Record<string, { icon: LucideIcon; color: string }>

interface Moment {
  kind: keyof typeof LOOKS
  /** Where it stands in the order. */
  at: number
  when: string
  age: number | null
  title: string
  detail?: string | null
}

/** More than this is shown only when asked for. */
const AT_FIRST = 15
/** How long the world around somebody is followed whose death is not known. */
const LONG_LIFE = 90

const year = (at: number): number => Math.floor(at / 10_000)

/** A life from beginning to end, if one likes with what happened in the world meanwhile. */
export function PersonTimeline({ person, className }: { person: Person; className?: string }): JSX.Element {
  const { t, i18n } = useTranslation()
  const formatDate = useDateFormat()
  const period = usePeriodFormat()
  const families = useAppStore((s) => s.families)
  const peopleById = useAppStore((s) => s.peopleById)
  const occupations = usePersonData<Occupation[]>(
    () => window.api.occupations.listForPerson(person.id),
    [],
    person.id
  )
  const events = usePersonData<EventRecord[]>(() => window.api.events.forPerson(person.id), [], person.id)
  const [withWorld, setWithWorld] = useState(false)
  const [all, setAll] = useState(false)

  const life = useMemo(() => {
    const moments: Moment[] = []
    const born = dateSortKey(person.birthDate, 0)
    const add = (
      kind: Moment['kind'],
      date: string | null | undefined,
      title: string,
      detail?: string | null,
      { until, notBefore = born }: { until?: string | null; notBefore?: number } = {}
    ): void => {
      const at = dateSortKey(date, 0)
      if (!date || !at) return
      moments.push({
        kind,
        // Of what is known by the year only, nothing comes before the birth in it.
        at: at < notBefore && year(at) === year(notBefore) ? notBefore : at,
        when: until ? period(date, until) : formatDate(date),
        age: kind === 'birth' ? null : ageAt(person.birthDate, date),
        title,
        detail
      })
    }

    add('birth', person.birthDate, t('person.birth'), person.birthPlace)
    add('christening', person.christeningDate, t('person.christening'), person.christeningPlace)
    for (const o of occupations) add('occupation', o.startDate, o.title, o.note, { until: o.endDate })
    for (const e of events) {
      const type = e.type.toLowerCase()
      add(
        type === 'residence' || type === 'military' ? type : 'other',
        e.date,
        eventTypeName(t, e.type),
        [e.value, e.place].filter(Boolean).join(' · '),
        { until: e.endDate }
      )
    }
    for (const f of families) {
      if (f.husbandId !== person.id && f.wifeId !== person.id) continue
      const spouse = peopleById.get((f.husbandId === person.id ? f.wifeId : f.husbandId) ?? '')
      add(
        'marriage',
        f.marriageDate,
        spouse ? t('timeline.marriedTo', { name: fullName(spouse) }) : t('person.marriage'),
        f.marriagePlace
      )
      for (const id of f.childIds) {
        const child = peopleById.get(id)
        if (child) add('child', child.birthDate, t('timeline.childBorn', { name: fullName(child) }), child.birthPlace)
      }
    }
    add('death', person.deathDate, t('person.death'), person.deathPlace)
    add('burial', person.burialDate, t('person.burial'), person.burialPlace, {
      notBefore: dateSortKey(person.deathDate, 0)
    })
    return moments
  }, [person, occupations, events, families, peopleById, t, formatDate, period])

  const world = useMemo(() => {
    const from = Number(yearOf(person.birthDate))
    if (!from) return []
    return worldEventsInRange(from, Number(yearOf(person.deathDate)) || from + LONG_LIFE).map(
      (e): Moment => ({
        kind: 'world',
        // What happened to the person in the same year comes first.
        at: e.from * 10_000 + 9_999,
        when: worldEventYears(e),
        age: ageAt(person.birthDate, String(e.from)),
        title: worldEventTitle(e, i18n.language)
      })
    )
  }, [person.birthDate, person.deathDate, i18n.language])

  const moments = [...life, ...(withWorld ? world : [])].sort((a, b) => a.at - b.at)
  const shown = all || withWorld ? moments : moments.slice(0, AT_FIRST)

  return (
    <SectionCard
      icon={History}
      title={t('timeline.title')}
      note={!moments.length && t('timeline.empty')}
      aside={
        world.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={withWorld}
            title={t('timeline.worldEventsHint')}
            onClick={() => setWithWorld(!withWorld)}
            className={cn('gap-1.5 px-2.5', withWorld ? 'tm-chosen' : 'text-muted-foreground')}
          >
            <Globe2 />
            {t('timeline.worldEvents')}
          </Button>
        )
      }
      className={className}
      bodyClassName="min-h-0 overflow-y-auto pb-4"
    >
      {shown.length > 0 && (
        <ol className="relative before:absolute before:bottom-4 before:left-3 before:top-4 before:w-px before:bg-border">
          {shown.map((m, i) => (
            <li key={i} className="relative flex gap-3 py-1.5 text-[13px] leading-5">
              <EventDot {...LOOKS[m.kind]} className="h-6 w-6 [&>svg]:h-3.5 [&>svg]:w-3.5" />
              <div className={cn('min-w-0 flex-1 pt-0.5', m.kind === 'world' && 'text-muted-foreground')}>
                <p className="text-xs leading-5 text-muted-foreground">
                  <span className="font-semibold tabular-nums text-foreground">{m.when}</span>
                  {m.age !== null && m.age >= 0 && ` · ${t('timeline.age', { n: m.age })}`}
                </p>
                <p>
                  {m.title}
                  {m.detail && <span className="text-muted-foreground"> · {m.detail}</span>}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
      {shown.length < moments.length && (
        <Button variant="ghost" size="sm" onClick={() => setAll(true)} className="mt-1 text-muted-foreground">
          <ChevronDown />
          {t('timeline.openMore', { count: moments.length - shown.length })}
        </Button>
      )}
    </SectionCard>
  )
}
