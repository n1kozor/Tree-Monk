import { useTranslation } from 'react-i18next'
import type { Member, MemberGroup } from '@/components/person/Members'
import { usePersonData } from '@/hooks/usePersonData'
import { useAppStore } from '@/store/useAppStore'

/*
 * Who had a part in what happened to somebody, as <Members> shows them. Every one of
 * these reads the people once more when anything about anybody has changed.
 */

const named = (ids: readonly string[]): Member[] => ids.map((personId) => ({ personId }))

export function useGodparents(personId: string): MemberGroup {
  const { t } = useTranslation()
  const changed = useAppStore((s) => s.bumpPersonSync)
  const { godparents } = window.api
  return {
    label: t('godparents.title'),
    one: t('godparents.one'),
    addTitle: t('godparents.addTitle'),
    members: named(usePersonData<string[]>(() => godparents.listForPerson(personId), [], personId)),
    exclude: [personId],
    onAdd: (id) => godparents.add(personId, id).then(changed),
    onRemove: (id) => godparents.remove(personId, id).then(changed)
  }
}

/** Who witnessed a christening (of a person) or a wedding (of a couple). */
export function useWitnesses(ownerType: 'person' | 'family', ownerId: string): MemberGroup {
  const { t } = useTranslation()
  const changed = useAppStore((s) => s.bumpPersonSync)
  const couple = useAppStore((s) => (ownerType === 'family' ? s.families.find((f) => f.id === ownerId) : undefined))
  const { witnesses } = window.api
  return {
    label: t(ownerType === 'person' ? 'witnesses.christeningTitle' : 'witnesses.marriageTitle'),
    one: t('witnesses.one'),
    addTitle: t('witnesses.addTitle'),
    members: named(usePersonData<string[]>(() => witnesses.forOwner(ownerType, ownerId), [], ownerType, ownerId)),
    // Nobody is a witness of their own.
    exclude: [ownerId, couple?.husbandId, couple?.wifeId].filter((id): id is string => !!id),
    onAdd: (id) => witnesses.add(ownerType, ownerId, id).then(changed),
    onRemove: (id) => witnesses.remove(ownerType, ownerId, id).then(changed)
  }
}

/**
 * Who else was there, each as something: the midwife, the priest, the doctor.
 *
 * @param tag BIRT, CHR, DEAT or BURI
 * @param roles who there usually is (`person.roles.*`); the likeliest first
 */
export function useParticipants(personId: string, tag: string, roles: readonly string[]): MemberGroup {
  const { t } = useTranslation()
  const changed = useAppStore((s) => s.bumpPersonSync)
  const { factParticipants } = window.api
  const set = (id: string, role: string | null): Promise<void> =>
    factParticipants.add(personId, tag, id, role).then(changed)
  return {
    label: t('participants.title'),
    one: t('participants.one'),
    addTitle: t('participants.addTitle'),
    members: usePersonData<Member[]>(() => factParticipants.forFact(personId, tag), [], personId, tag),
    exclude: [personId],
    roles: roles.map((role) => t(`person.roles.${role}`)),
    onAdd: set,
    onRole: set,
    onRemove: (id) => factParticipants.remove(personId, tag, id).then(changed)
  }
}
