import { useState } from 'react'
import { CopyPlus, FileText, HeartPulse, Plus, StickyNote, UserPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ageAt } from '@shared/dates'
import type { Person } from '@shared/types'
import { DateInput } from '@/components/common/DateInput'
import { EventDot } from '@/components/common/EventDot'
import { PlaceInput } from '@/components/common/PlaceInput'
import { RecordDialog } from '@/components/common/RecordDialog'
import { FactSources } from '@/components/person/FactSources'
import { AddMemberDialog, MemberChips, type MemberGroup } from '@/components/person/Members'
import { AddSourceDialog } from '@/components/person/SourceDialogs'
import { SectionCard } from '@/components/ui/card'
import { Check } from '@/components/ui/check'
import { FadeOut } from '@/components/ui/dialog'
import { MoreMenu } from '@/components/ui/more-menu'
import { Textarea } from '@/components/ui/textarea'
import { useDatePlaceholder } from '@/hooks/useDateFormat'
import { useGodparents, useParticipants, useWitnesses } from '@/hooks/useMemberGroups'
import type { PersonRecord } from '@/hooks/usePersonRecord'
import type { PersonSourceData } from '@/hooks/usePersonSources'
import { EVENTS } from '@/lib/eventLook'

const VITALS = {
  birth: {
    title: 'person.birth',
    date: 'birthDate',
    place: 'birthPlace',
    note: 'birthNote',
    tag: 'BIRT',
    /** An entry of the christening proves the birth as well. */
    provenBy: ['BIRT', 'CHR'],
    roles: ['midwife', 'doctor', 'informant'],
    /** Registers often know only one of the two. */
    like: 'christening',
    copy: 'person.copyChristeningToBirth'
  },
  christening: {
    title: 'person.christening',
    date: 'christeningDate',
    place: 'christeningPlace',
    note: 'christeningNote',
    tag: 'CHR',
    provenBy: ['CHR'],
    roles: ['priest', 'witness'],
    like: 'birth',
    copy: 'person.copyBirthToChristening'
  },
  death: {
    title: 'person.death',
    date: 'deathDate',
    place: 'deathPlace',
    note: 'deathNote',
    tag: 'DEAT',
    provenBy: ['DEAT'],
    roles: ['doctor', 'informant'],
    like: undefined,
    copy: ''
  },
  burial: {
    title: 'person.burial',
    date: 'burialDate',
    place: 'burialPlace',
    note: 'burialNote',
    tag: 'BURI',
    provenBy: ['BURI'],
    roles: ['priest', 'undertaker'],
    like: undefined,
    copy: ''
  }
} as const

type VitalKind = keyof typeof VITALS

function NoteDialog({
  about,
  text,
  onSave,
  onClose
}: {
  about: string
  text: string
  onSave: (text: string) => Promise<void>
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const [draft, setDraft] = useState(text)
  return (
    <RecordDialog
      icon={StickyNote}
      title={t('person.srcNote')}
      note={about}
      onSave={() => onSave(draft)}
      onClose={onClose}
    >
      <Textarea
        autoFocus
        rows={7}
        aria-label={t('person.srcNote')}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
    </RecordDialog>
  )
}

/** What can be known of a death without its date, and only as long as it can be true. */
function DeathChecks({ record: { person, save } }: { record: PersonRecord }): JSX.Element | null {
  const { t } = useTranslation()
  const { birthDate, deathDate, deceased, stillborn } = person
  const dated = !!deathDate
  const lived = dated && (ageAt(birthDate, deathDate) ?? 0) > 0
  if (dated && lived && !stillborn) return null
  return (
    <div className="flex flex-wrap gap-x-6">
      {!dated && (
        <Check
          label={t('person.deceased')}
          checked={deceased || !!stillborn}
          disabled={!!stillborn}
          onChange={(gone) => void save({ deceased: gone })}
        />
      )}
      <Check
        label={t('person.stillborn')}
        checked={!!stillborn}
        onChange={(yes) => void save(yes ? { stillborn: true, deceased: true } : { stillborn: false })}
      />
    </div>
  )
}

/** One of the four: when and where, who was there, and what proves it. */
function Vital({
  kind,
  record,
  sources,
  people = []
}: {
  kind: VitalKind
  record: PersonRecord
  sources: PersonSourceData
  /** Who had a part in it besides those every such event can have. */
  people?: readonly MemberGroup[]
}): JSX.Element {
  const { t } = useTranslation()
  const datePlaceholder = useDatePlaceholder()
  const { person, type, save, saveDate } = record
  const vital = VITALS[kind]
  const { date, place, note, tag } = vital
  const title = t(vital.title)
  const groups = [...people, useParticipants(person.id, tag, vital.roles)]
  const [adding, setAdding] = useState<'source' | 'note' | number | null>(null)
  const done = (): void => setAdding(null)

  // Only into what is empty: nothing that is known is written over.
  const other = vital.like && VITALS[vital.like]
  const copied: Partial<Person> = {
    ...(other && !person[date] && person[other.date] && { [date]: person[other.date] }),
    ...(other && !person[place] && person[other.place] && { [place]: person[other.place] })
  }

  return (
    <section className="min-w-0 space-y-2.5">
      <header className="flex h-8 items-center gap-2.5">
        <EventDot {...EVENTS[kind]} />
        <h3 className="min-w-0 flex-1 truncate text-[13px] font-semibold">{title}</h3>
        <FactSources personId={person.id} sources={sources} tags={vital.provenBy} about={title} />
        <MoreMenu
          icon={Plus}
          label={`${title}: ${t('common.add')}`}
          items={[
            Object.keys(copied).length > 0 && {
              icon: CopyPlus,
              label: t(vital.copy),
              onClick: () => save(copied)
            },
            { icon: FileText, label: t('person.source'), onClick: () => setAdding('source') },
            !person[note] && { icon: StickyNote, label: t('person.srcNote'), onClick: () => setAdding('note') },
            ...groups.map(({ one }, i) => ({ icon: UserPlus, label: one, onClick: () => setAdding(i) }))
          ]}
        />
      </header>
      <div className="grid grid-cols-[2fr_3fr] gap-2">
        <DateInput
          aria-label={`${title} · ${t('person.date')}`}
          value={person[date] ?? ''}
          placeholder={datePlaceholder}
          onValueChange={(value) => type({ [date]: value })}
          onCommit={() => void saveDate(date)}
        />
        <PlaceInput
          label={`${title} · ${t('person.place')}`}
          value={person[place] ?? ''}
          placeholder={t('person.place')}
          onChange={(value) => type({ [place]: value })}
          onCommit={() => void save()}
        />
      </div>
      {kind === 'death' && <DeathChecks record={record} />}
      {person[note] && (
        <button
          type="button"
          onClick={() => setAdding('note')}
          title={t('common.edit')}
          className="block w-full rounded-lg bg-foreground/[0.04] px-3 py-2 text-left text-xs leading-5 text-muted-foreground transition-colors hover:bg-foreground/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="line-clamp-3 whitespace-pre-line">{person[note]}</span>
        </button>
      )}
      {groups.map((group) => (
        <MemberChips key={group.one} {...group} />
      ))}

      <FadeOut>
        {adding === 'source' && (
          <AddSourceDialog personId={person.id} sources={sources} tag={tag} about={title} onClose={done} />
        )}
      </FadeOut>
      <FadeOut>
        {adding === 'note' && (
          <NoteDialog
            about={title}
            text={person[note] ?? ''}
            onSave={(text) => save({ [note]: text })}
            onClose={done}
          />
        )}
      </FadeOut>
      <FadeOut>{typeof adding === 'number' && <AddMemberDialog group={groups[adding]} onClose={done} />}</FadeOut>
    </section>
  )
}

/** Birth, christening, death and burial, side by side where there is room. */
export function VitalEvents({
  record,
  sources
}: {
  record: PersonRecord
  sources: PersonSourceData
}): JSX.Element {
  const { t } = useTranslation()
  const { id } = record.person
  const atFont = [useGodparents(id), useWitnesses('person', id)]
  return (
    <SectionCard
      icon={HeartPulse}
      title={t('person.vitalEvents')}
      bodyClassName="grid gap-x-8 gap-y-6 [grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))]"
    >
      {(Object.keys(VITALS) as VitalKind[]).map((kind) => (
        <Vital
          key={kind}
          kind={kind}
          record={record}
          sources={sources}
          people={kind === 'christening' ? atFont : undefined}
        />
      ))}
    </SectionCard>
  )
}
