import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { AvatarStack } from '@/components/common/AvatarStack'
import { ScopePicker, useScopedPeople, useScopeRootId } from '@/components/common/ScopePicker'
import { Page, PageBody, PageHeader, PageToolbar } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Check } from '@/components/ui/check'
import { ListRow } from '@/components/ui/list-row'
import { Select } from '@/components/ui/select'
import { useMonthNames } from '@/hooks/useMonthNames'
import { buildMonthEvents, type CalEvent, type EventKind } from '@/lib/calendar'
import type { DashboardScope } from '@/lib/dashboardScope'
import { EVENTS } from '@/lib/eventLook'
import { cn, fullName, sentenceCase } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

const KINDS: readonly EventKind[] = ['birth', 'marriage', 'death']
/** So many fit into a day of the grid. */
const LINES = 3

const whose = ({ primary, partner }: CalEvent): string =>
  partner ? `${fullName(primary)} & ${fullName(partner)}` : fullName(primary)

/** Every birth, wedding and death on its day of the year, whatever year it was. */
export function CalendarView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const people = useAppStore((s) => s.people)
  const peopleById = useAppStore((s) => s.peopleById)
  const families = useAppStore((s) => s.families)
  const rootId = useScopeRootId()

  const [today] = useState(() => new Date())
  const [{ month, day }, setShown] = useState({ month: today.getMonth(), day: today.getDate() })
  const [scope, setScope] = useState<DashboardScope>(rootId ? 'ancestors' : 'all')
  const [spouses, setSpouses] = useState(false)
  const scoped = useScopedPeople(scope, spouses)
  const [kinds, setKinds] = useState<Record<EventKind, boolean>>({ birth: true, marriage: true, death: true })

  const { byDay, undated, total } = useMemo(
    () =>
      buildMonthEvents({
        month: month + 1,
        people,
        families,
        peopleById,
        scopeIds: scope === 'all' ? null : new Set(scoped.people.map((p) => p.id)),
        kinds
      }),
    [month, people, families, peopleById, scope, scoped, kinds]
  )

  const months = useMonthNames().long.map((name) => sentenceCase(name, i18n.language))
  const weekdays = useMemo(() => {
    const { format } = new Intl.DateTimeFormat(i18n.language, { weekday: 'short' })
    // The first of January 2024 was a Monday.
    return Array.from({ length: 7 }, (_, i) => format(new Date(2024, 0, 1 + i)))
  }, [i18n.language])
  const year = today.getFullYear()
  const daysBefore = (new Date(year, month, 1).getDay() + 6) % 7
  const days = new Date(year, month + 1, 0).getDate()

  const show = (next: number): void => {
    const wrapped = (next + 12) % 12
    setShown({ month: wrapped, day: wrapped === today.getMonth() ? today.getDate() : 1 })
  }

  return (
    <Page data-testid="calendar">
      <PageHeader
        view="calendar"
        subtitle={`${months[month]} · ${t('calendar.count', { count: total })}`}
        actions={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {KINDS.map((kind) => {
              const { icon: Icon, color } = EVENTS[kind]
              return (
                <Check
                  key={kind}
                  checked={kinds[kind]}
                  onChange={(on) => setKinds((all) => ({ ...all, [kind]: on }))}
                  label={
                    <span className="flex items-center gap-1.5">
                      <Icon className="h-3.5 w-3.5" style={{ color }} />
                      {t(`calendar.${kind}`)}
                    </span>
                  }
                />
              )
            })}
          </div>
        }
      />
      <PageToolbar>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="icon" title={t('calendar.previous')} onClick={() => show(month - 1)}>
              <ChevronLeft />
            </Button>
            <Select
              className="w-36"
              label={t('calendar.month')}
              value={String(month)}
              onChange={(value) => show(Number(value))}
              options={months.map((label, i) => ({ value: String(i), label }))}
              data-testid="calendar-month"
            />
            <Button variant="outline" size="icon" title={t('calendar.next')} onClick={() => show(month + 1)}>
              <ChevronRight />
            </Button>
            <Button variant="outline" onClick={() => show(today.getMonth())}>
              {t('calendar.today')}
            </Button>
          </div>
          <ScopePicker value={scope} onChange={setScope} spouses={spouses} onSpousesChange={setSpouses} />
        </div>
      </PageToolbar>

      <PageBody className="flex min-h-full flex-col gap-5 xl:flex-row">
        <Card className="flex min-w-0 flex-1 flex-col p-4">
          <div className="grid grid-cols-7 gap-1.5 pb-1.5">
            {weekdays.map((name) => (
              <span key={name} className="text-center text-xs font-medium text-muted-foreground">
                {name}
              </span>
            ))}
          </div>
          <div className="grid flex-1 auto-rows-[minmax(7rem,1fr)] grid-cols-7 gap-1.5">
            {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
              <Day
                key={d}
                day={d}
                events={byDay.get(d) ?? []}
                today={month === today.getMonth() && d === today.getDate()}
                chosen={d === day}
                onClick={() => setShown({ month, day: d })}
                style={d === 1 ? { gridColumnStart: daysBefore + 1 } : undefined}
              />
            ))}
          </div>
        </Card>

        <div className="shrink-0 space-y-5 xl:w-80">
          <Card>
            <h2 className="flex items-baseline gap-2 px-5 pb-2 pt-4">
              <span className="text-2xl font-semibold tabular-nums">{day}</span>
              <span className="text-sm font-medium text-muted-foreground">{months[month]}</span>
            </h2>
            <EventList events={byDay.get(day) ?? []} year={year} empty={t('calendar.noEventsDay')} />
          </Card>
          {undated.length > 0 && (
            <Card>
              <h2 className="px-5 pb-2 pt-4 text-sm font-semibold">{t('calendar.undated')}</h2>
              <EventList events={undated} year={year} />
            </Card>
          )}
        </div>
      </PageBody>
    </Page>
  )
}

function Day({
  day,
  events,
  today,
  chosen,
  onClick,
  style
}: {
  day: number
  events: readonly CalEvent[]
  today: boolean
  chosen: boolean
  onClick: () => void
  style?: React.CSSProperties
}): JSX.Element {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={chosen}
      style={style}
      className={cn(
        'flex min-w-0 flex-col gap-1 overflow-hidden rounded-xl border border-border/60 p-1.5 text-left transition-colors hover:border-primary/50',
        chosen && 'tm-chosen'
      )}
    >
      <span
        className={cn(
          'grid h-6 min-w-6 place-items-center self-start rounded-full text-xs font-semibold tabular-nums',
          today ? 'bg-primary text-primary-foreground' : !events.length && 'text-muted-foreground'
        )}
      >
        {day}
      </span>
      {events.slice(0, LINES).map((event) => {
        const { icon: Icon, color } = EVENTS[event.kind]
        return (
          <span
            key={`${event.kind}-${event.personId}`}
            className="flex w-full items-center gap-1 rounded-md px-1.5 text-[11px] leading-[1.15rem] text-foreground"
            style={{ backgroundColor: `${color}1f` }}
          >
            <Icon className="h-3 w-3 shrink-0" style={{ color }} />
            <span className="truncate">{whose(event)}</span>
          </span>
        )
      })}
      {events.length > LINES && (
        <span className="px-1.5 text-[11px] leading-3 text-muted-foreground">
          {t('calendar.more', { count: events.length - LINES })}
        </span>
      )}
    </button>
  )
}

function EventList({
  events,
  year,
  empty
}: {
  events: readonly CalEvent[]
  /** This year, to say how long ago it was. */
  year: number
  empty?: string
}): JSX.Element {
  const { t } = useTranslation()
  const selectPerson = useAppStore((s) => s.selectPerson)
  if (!events.length) return <p className="px-5 pb-6 pt-3 text-center text-[13px] text-muted-foreground">{empty}</p>
  return (
    <ul className="px-2 pb-2">
      {events.map((event) => {
        const { icon: Icon, color } = EVENTS[event.kind]
        const facts = [
          t(`calendar.${event.kind}Label`),
          event.year,
          event.year && event.year < year && t('calendar.yearsAgo', { count: year - event.year }),
          event.ageAtDeath != null && t('calendar.aged', { n: event.ageAtDeath })
        ]
        return (
          <li key={`${event.kind}-${event.personId}`}>
            <ListRow onClick={() => selectPerson(event.personId)}>
              <AvatarStack people={event.partner ? [event.primary, event.partner] : [event.primary]} size="h-9 w-9" />
              <span className="min-w-0 flex-1">
                <span className="block break-words font-medium leading-5">{whose(event)}</span>
                <span className="flex items-start gap-1.5 text-xs leading-4 text-muted-foreground">
                  <Icon className="mt-0.5 h-3 w-3 shrink-0" style={{ color }} />
                  {facts.filter(Boolean).join(' · ')}
                </span>
              </span>
            </ListRow>
          </li>
        )
      })}
    </ul>
  )
}
