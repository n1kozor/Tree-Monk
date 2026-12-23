import { useEffect, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { normalizeDate } from '@shared/dates'
import type { EventInput, EventParticipant, EventRecord, EventType } from '@shared/types'
import { DateInput } from '@/components/common/DateInput'
import { PlaceInput } from '@/components/common/PlaceInput'
import { RecordDialog } from '@/components/common/RecordDialog'
import { FactList, FactText } from '@/components/person/FactList'
import { Members } from '@/components/person/Members'
import { AddButton } from '@/components/ui/add-button'
import { SectionCard } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useDateFormat, useDatePlaceholder, usePeriodFormat } from '@/hooks/useDateFormat'
import { usePersonData } from '@/hooks/usePersonData'
import { eventTypeName } from '@/lib/eventType'
import { toastUndo } from '@/lib/toastUndo'
import { useAppStore } from '@/store/useAppStore'

/** What can happen to a person, and to a couple. */
const TYPES: Record<Owner['type'], readonly EventType[]> = {
  person: [
    'residence',
    'divorce',
    'military',
    'nationality',
    'caste',
    'title',
    'description',
    'naturalization',
    'cremation',
    'education',
    'religious',
    'other'
  ],
  family: ['engagement', 'banns', 'civilMarriage', 'churchMarriage', 'divorce', 'separation', 'other']
}
const ROLES = ['priest', 'midwife', 'officiant', 'donor', 'gravedigger']

interface Owner {
  type: 'person' | 'family'
  id: string
}

async function create(owner: Owner, content: EventInput, people: readonly EventParticipant[]): Promise<void> {
  const { events, eventParticipants } = window.api
  const { id } = await (owner.type === 'person'
    ? events.create(owner.id, content)
    : events.createForFamily(owner.id, content))
  for (const { personId, role } of people) await eventParticipants.set(id, personId, role)
}

function EventDialog({
  owner,
  event,
  onClose
}: {
  owner: Owner
  event?: EventRecord
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  const datePlaceholder = useDatePlaceholder()
  const changed = useAppStore((s) => s.bumpPersonSync)
  const person = useAppStore((s) => (owner.type === 'person' ? s.peopleById.get(owner.id) : undefined))
  const [form, setForm] = useState({
    type: event?.type ?? TYPES[owner.type][0],
    value: event?.value ?? '',
    place: event?.place ?? '',
    date: event?.date ?? '',
    endDate: event?.endDate ?? '',
    note: event?.note ?? ''
  })
  const change = (part: Partial<typeof form>): void => setForm((f) => ({ ...f, ...part }))

  // Who took part is kept with everything else, when the window is saved.
  const [before, setBefore] = useState<EventParticipant[]>([])
  const [people, setPeople] = useState<EventParticipant[]>([])
  useEffect(() => {
    if (!event) return
    void window.api.eventParticipants.forEvent(event.id).then((found) => {
      setBefore(found)
      setPeople(found)
    })
  }, [event])

  const content = {
    type: form.type.trim() || 'other',
    value: form.value.trim() || null,
    place: form.place.trim() || null,
    date: normalizeDate(form.date) || null,
    endDate: normalizeDate(form.endDate) || null,
    note: form.note.trim() || null
  }
  const save = async (): Promise<void> => {
    const { events, eventParticipants } = window.api
    if (event) {
      await events.update(event.id, content)
      for (const { personId } of before)
        if (!people.some((p) => p.personId === personId)) await eventParticipants.remove(event.id, personId)
      for (const p of people)
        if (!before.some((b) => b.personId === p.personId && b.role === p.role))
          await eventParticipants.set(event.id, p.personId, p.role)
    } else await create(owner, content, people)
    changed()
  }
  const remove = async ({ id, ownerId: _, ownerType: __, ...was }: EventRecord): Promise<void> => {
    await window.api.events.remove(id)
    changed()
    toastUndo(t('common.deleted', { name: eventTypeName(t, was.type) }), () => create(owner, was, before).then(changed))
  }

  // Lived there all their life: the dates are known already.
  const lived = form.type === 'residence' ? person : undefined
  const known = (date: string | null | undefined, label: string, part: 'date' | 'endDate'): JSX.Element | undefined =>
    date && date !== form[part] ? (
      <button type="button" onClick={() => change({ [part]: date })} className="text-primary hover:underline">
        {label} ({formatDate(date)})
      </button>
    ) : undefined

  // One that came from elsewhere under another name keeps it.
  const types: readonly string[] =
    !event || TYPES[owner.type].includes(event.type as EventType) ? TYPES[owner.type] : [event.type, ...TYPES[owner.type]]

  return (
    <RecordDialog
      icon={CalendarDays}
      title={t(event ? 'events.edit' : 'events.addTitle')}
      wide
      onSave={save}
      onDelete={event && (() => remove(event))}
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('person.srcEvent')}>
          <Select
            className="w-full"
            label={t('person.srcEvent')}
            value={form.type}
            onChange={(type) => change({ type })}
            options={types.map((value) => ({ value, label: eventTypeName(t, value) }))}
          />
        </Field>
        <Field label={t('events.value')}>
          <Input value={form.value} onChange={(e) => change({ value: e.target.value })} />
        </Field>
        <Field label={t('events.from')} note={known(lived?.birthDate, t('events.fromBirth'), 'date')}>
          <DateInput value={form.date} onValueChange={(date) => change({ date })} placeholder={datePlaceholder} />
        </Field>
        <Field label={t('events.to')} note={known(lived?.deathDate, t('events.toDeath'), 'endDate')}>
          <DateInput
            value={form.endDate}
            onValueChange={(endDate) => change({ endDate })}
            placeholder={datePlaceholder}
          />
        </Field>
      </div>
      <Field label={t('person.place')}>
        <PlaceInput value={form.place} onChange={(place) => change({ place })} />
      </Field>
      <Field label={t('person.srcNote')}>
        <Textarea rows={3} value={form.note} onChange={(e) => change({ note: e.target.value })} />
      </Field>
      <div className="flex flex-wrap gap-y-1.5">
        <Members
          group={{
            label: t('participants.title'),
            one: t('participants.one'),
            addTitle: t('participants.addTitle'),
            members: people,
            roles: ROLES.map((role) => t(`participants.roles.${role}`)),
            onAdd: (personId, role) => setPeople((p) => [...p, { personId, role }]),
            onRemove: (personId) => setPeople((p) => p.filter((each) => each.personId !== personId)),
            onRole: (personId, role) =>
              setPeople((p) => p.map((each) => (each.personId === personId ? { personId, role } : each)))
          }}
        />
      </div>
    </RecordDialog>
  )
}

const useEvents = (owner: Owner): EventRecord[] =>
  usePersonData<EventRecord[]>(
    () => (owner.type === 'person' ? window.api.events.forPerson(owner.id) : window.api.events.forFamily(owner.id)),
    [],
    owner.id
  )

function EventList({ list, onOpen }: { list: EventRecord[]; onOpen: (event: EventRecord) => void }): JSX.Element {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  const period = usePeriodFormat()
  const changed = useAppStore((s) => s.bumpPersonSync)
  return (
    <FactList items={list} onOpen={onOpen} onReorder={(ids) => void window.api.events.reorder(ids).then(changed)}>
      {(e) => (
        <FactText
          title={eventTypeName(t, e.type)}
          when={e.endDate ? period(e.date, e.endDate) : formatDate(e.date)}
        >
          {[[e.value, e.place].filter(Boolean).join(' · '), e.note].filter(Boolean).join('\n')}
        </FactText>
      )}
    </FactList>
  )
}

/** What happened in a life besides what everybody has: where they lived, the army, school. */
export function PersonEvents({ personId }: { personId: string }): JSX.Element {
  const { t } = useTranslation()
  const owner: Owner = { type: 'person', id: personId }
  const list = useEvents(owner)
  const [editing, setEditing] = useState<EventRecord | 'new' | null>(null)
  return (
    <>
      <SectionCard
        icon={CalendarDays}
        title={t('events.title')}
        note={!list.length && t('events.hint')}
        aside={
          <AddButton title={t('events.addTitle')} onClick={() => setEditing('new')}>
            {t('common.add')}
          </AddButton>
        }
        bodyClassName="px-2 pb-2"
      >
        {list.length > 0 && <EventList list={list} onOpen={setEditing} />}
      </SectionCard>
      <FadeOut>
        {editing && (
          <EventDialog owner={owner} event={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />
        )}
      </FadeOut>
    </>
  )
}

/** The events of a couple: engagement, the weddings, a divorce. Goes into a box that
 *  wraps, like <Members>. */
export function FamilyEvents({ familyId }: { familyId: string }): JSX.Element {
  const { t } = useTranslation()
  const owner: Owner = { type: 'family', id: familyId }
  const list = useEvents(owner)
  const [editing, setEditing] = useState<EventRecord | 'new' | null>(null)
  return (
    <>
      {list.length > 0 && (
        <div className="basis-full space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{t('events.familyTitle')}</p>
          <div className="-mx-3">
            <EventList list={list} onOpen={setEditing} />
          </div>
        </div>
      )}
      <AddButton className="order-last" onClick={() => setEditing('new')}>
        {t('person.srcEvent')}
      </AddButton>
      <FadeOut>
        {editing && (
          <EventDialog owner={owner} event={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />
        )}
      </FadeOut>
    </>
  )
}
