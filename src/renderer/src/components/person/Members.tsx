import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PersonChip } from '@/components/common/PersonChip'
import { SuggestInput } from '@/components/common/SuggestInput'
import { RelativeDialog } from '@/components/person/RelativeDialog'
import { AddButton } from '@/components/ui/add-button'
import { FadeOut } from '@/components/ui/dialog'
import { toastUndo } from '@/lib/toastUndo'
import { fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

export interface Member {
  personId: string
  role?: string | null
}

/** What they were there as; free to write, because registers word it in every way. */
function RoleField({
  role,
  roles,
  onSave
}: {
  role: string
  roles: readonly string[]
  onSave: (role: string) => void
}): JSX.Element {
  const { t } = useTranslation()
  const [text, setText] = useState(role)
  return (
    <SuggestInput
      from={roles}
      value={text}
      onValueChange={setText}
      onBlur={() => text.trim() !== role && onSave(text.trim())}
      placeholder={t('person.role')}
      aria-label={t('person.role')}
      wrapperClassName="w-32 shrink-0"
      className="h-7 rounded-lg border-transparent bg-secondary/60 px-2 text-xs"
    />
  )
}

/** The people who had a part in something: godparents, witnesses, the midwife at a birth. */
export interface MemberGroup {
  label: string
  /** What one of them is called. */
  one: string
  /** Over the window that adds one. */
  addTitle: string
  members: readonly Member[]
  /** Who does not come into question, besides those who are there. */
  exclude?: readonly string[]
  /** The usual parts in it. Without them nobody is asked for one. */
  roles?: readonly string[]
  onAdd: (personId: string, role: string | null) => unknown
  onRemove: (personId: string) => unknown
  onRole?: (personId: string, role: string | null) => unknown
}

/** Those who are there, under what they are; nothing without anybody. */
export function MemberChips({ label, members, roles, onAdd, onRemove, onRole }: MemberGroup): JSX.Element | null {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const selectPerson = useAppStore((s) => s.selectPerson)

  const present = members.flatMap(({ personId, role }) => {
    const person = peopleById.get(personId)
    return person ? [{ person, role: role ?? null }] : []
  })
  const remove = async (personId: string, role: string | null, name: string): Promise<void> => {
    await onRemove(personId)
    toastUndo(t('common.unlinked', { name }), () => onAdd(personId, role))
  }

  if (!present.length) return null
  return (
    <div className="basis-full space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {present.map(({ person, role }) => (
          <PersonChip
            key={person.id}
            person={person}
            onOpen={() => selectPerson(person.id)}
            onRemove={() => void remove(person.id, role, fullName(person))}
          >
            {roles && (
              <RoleField
                key={role}
                role={role ?? ''}
                roles={roles}
                onSave={(next) => void onRole?.(person.id, next || null)}
              />
            )}
          </PersonChip>
        ))}
      </div>
    </div>
  )
}

/** Adds one more, who need not be in the tree yet. */
export function AddMemberDialog({ group, onClose }: { group: MemberGroup; onClose: () => void }): JSX.Element {
  const { addTitle, members, exclude = [], roles, onAdd } = group
  return (
    <RelativeDialog
      title={addTitle}
      start="existing"
      exclude={new Set([...exclude, ...members.map((m) => m.personId)])}
      // The first of the usual parts is the likeliest, and easily changed.
      onPick={(id) => onAdd(id, roles?.[0] ?? null)}
      onClose={onClose}
    />
  )
}

/**
 * Both, with a button. Goes into a box that wraps (`flex flex-wrap`): those who are
 * there take a row, the buttons gather after them.
 */
export function Members({ group }: { group: MemberGroup }): JSX.Element {
  const [adding, setAdding] = useState(false)
  return (
    <>
      <MemberChips {...group} />
      <AddButton className="order-last" onClick={() => setAdding(true)}>
        {group.one}
      </AddButton>
      <FadeOut>{adding && <AddMemberDialog group={group} onClose={() => setAdding(false)} />}</FadeOut>
    </>
  )
}
