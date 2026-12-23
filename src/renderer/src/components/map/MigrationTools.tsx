import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Pause, Play, Users, X } from 'lucide-react'
import { PersonField } from '@/components/common/PersonField'
import { FloatingPanel } from '@/components/layout/Canvas'
import { Button } from '@/components/ui/button'
import { ListRow } from '@/components/ui/list-row'
import { BRANCH_COLOR, type BranchKey, type MigMeeting } from '@/lib/migration'
import { cn } from '@/lib/utils'
import { MEETING_COLOR } from './colors'
import type { Migration } from './useMigration'

const BRANCHES = Object.keys(BRANCH_COLOR) as BranchKey[]

/** Play, pause and wind through the migration, under the map. */
export function MigrationBar({
  migration,
  meetingsOpen,
  onMeetings,
  onClose
}: {
  migration: Migration
  meetingsOpen: boolean
  onMeetings: (open: boolean) => void
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const { rootId, setRootId, data, year, setYear, playing, toggle, speed, nextSpeed } = migration
  const span = data?.span
  return (
    <section
      aria-label={t('atlas.mig.title')}
      className="glass-strong w-[36rem] min-w-0 space-y-3 rounded-2xl p-4 text-popover-foreground"
    >
      <div className="flex items-center gap-3">
        <PersonField label={t('atlas.mig.changeRoot')} value={rootId} onChange={setRootId} className="max-w-[14rem]" />
        <p className="min-w-0 flex-1 text-xs leading-4 text-muted-foreground">
          {t(rootId ? 'atlas.mig.subtitle' : 'atlas.mig.pickRoot')}
        </p>
        {span && <span className="text-2xl font-semibold tabular-nums">{year}</span>}
        <Button
          variant="ghost"
          size="icon"
          className="-mr-1.5 h-8 w-8 text-muted-foreground"
          onClick={onClose}
          title={t('common.close')}
        >
          <X />
        </Button>
      </div>
      {span && (
        <>
          <div className="flex items-center gap-3">
            <Button size="icon" className="shrink-0 rounded-full" onClick={toggle} title={t(playing ? 'atlas.mig.pause' : 'atlas.mig.play')}>
              {playing ? <Pause /> : <Play className="translate-x-px" />}
            </Button>
            <input
              type="range"
              aria-label={t('atlas.time')}
              min={span.min}
              max={span.max}
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              style={{ '--fill': `${((year - span.min) / Math.max(1, span.max - span.min)) * 100}%` } as CSSProperties}
              className="tm-slider min-w-0 flex-1 cursor-pointer appearance-none bg-transparent"
            />
            <Button variant="outline" size="sm" className="tabular-nums" onClick={nextSpeed} title={t('atlas.mig.speed')}>
              {speed} {t('atlas.mig.yps')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-pressed={meetingsOpen}
              className={cn('tabular-nums', meetingsOpen && 'tm-chosen hover:bg-primary/20 hover:text-primary')}
              onClick={() => onMeetings(!meetingsOpen)}
              title={t('atlas.mig.meetings')}
            >
              <Users style={{ color: MEETING_COLOR }} />
              {data.meetings.length}
            </Button>
          </div>
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] leading-4 text-muted-foreground">
            {BRANCHES.map((branch) => (
              <li key={branch} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: BRANCH_COLOR[branch] }} />
                {t(`atlas.mig.branch.${branch}`)}
              </li>
            ))}
          </ul>
        </>
      )}
      {data && !span && <p className="text-[13px] text-muted-foreground">{t('atlas.mig.empty')}</p>}
    </section>
  )
}

/** Where the father's and the mother's side lived at the same time. */
export function MeetingsPanel({
  meetings,
  onPick,
  onClose
}: {
  meetings: readonly MigMeeting[]
  onPick: (meeting: MigMeeting) => void
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  return (
    <FloatingPanel side="left" className="w-80" title={t('atlas.mig.meetings')} onClose={onClose}>
      <div className="p-2">
        {meetings.map((meeting) => (
          <ListRow
            key={`${meeting.lat},${meeting.lon}`}
            onClick={() => onPick(meeting)}
            className="items-start gap-2.5 px-2 py-1.5"
          >
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: MEETING_COLOR }} />
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-medium">{meeting.place}</span>
              <span className="block text-xs tabular-nums text-muted-foreground">
                {meeting.from}–{meeting.to} · {t('atlas.mig.people', { count: meeting.people.length })}
              </span>
            </span>
          </ListRow>
        ))}
        {!meetings.length && (
          <p className="px-2 py-4 text-center text-[13px] text-muted-foreground">{t('atlas.mig.noMeetings')}</p>
        )}
      </div>
    </FloatingPanel>
  )
}
