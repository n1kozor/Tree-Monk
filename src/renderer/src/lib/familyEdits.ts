import type { ChildRelation, Family, FamilyInput, Person } from '@shared/types'
import i18n from '@/i18n'
import { toastUndo } from '@/lib/toastUndo'
import { fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

export type Side = 'husbandId' | 'wifeId'

/** A place in a family somebody can take. */
export interface OpenPlace {
  kind: 'father' | 'mother' | 'partner' | 'child'
  /** Which of the two in the couple; a child is neither. */
  side?: Side
  /** The family it is in. Without one, a family comes into being with who is `beside`. */
  familyId?: string
  beside: Pick<FamilyInput, Side | 'childIds'>
}

/** What can be told about a relative besides who it is. */
export interface RelativeDetails {
  marriage?: { date: string | null; place: string | null }
  relation?: ChildRelation | null
}

const otherSide = (side: Side): Side => (side === 'husbandId' ? 'wifeId' : 'husbandId')

/** Which of the two somebody is, or would be. */
const sideOf = (person: Person, family?: Family): Side =>
  (family ? family.wifeId === person.id : person.sex === 'F') ? 'wifeId' : 'husbandId'

export const parentPlace = (child: string, side: Side, familyId?: string): OpenPlace => ({
  kind: side === 'wifeId' ? 'mother' : 'father',
  side,
  familyId,
  beside: { childIds: [child] }
})

export const partnerPlace = (person: Person, family?: Family): OpenPlace => {
  const own = sideOf(person, family)
  return { kind: 'partner', side: otherSide(own), familyId: family?.id, beside: { [own]: person.id } }
}

export const childPlace = (parent: Person, family?: Family): OpenPlace => ({
  kind: 'child',
  familyId: family?.id,
  beside: { [sideOf(parent, family)]: parent.id }
})

const familyOf = (id: string | undefined): Family | undefined =>
  useAppStore.getState().families.find((f) => f.id === id)

async function refresh(): Promise<void> {
  const { refreshPeople, refreshFamilies } = useAppStore.getState()
  await Promise.all([refreshPeople(), refreshFamilies()])
}

/** Puts somebody into an open place. */
export async function takePlace(
  { side, familyId, beside }: OpenPlace,
  personId: string,
  { marriage, relation }: RelativeDetails = {}
): Promise<void> {
  const { families } = window.api
  const family = familyOf(familyId)
  const change: FamilyInput = side
    ? {
        [side]: personId,
        // What is known already is not lost to a field left empty.
        ...(marriage?.date && { marriageDate: marriage.date }),
        ...(marriage?.place && { marriagePlace: marriage.place })
      }
    : { childIds: [...new Set([...(family?.childIds ?? []), personId])] }
  const { id } = family ? await families.update(family.id, change) : await families.create({ ...beside, ...change })
  if (relation) await families.setChildRelation(id, personId, 'both', relation)
  await refresh()
}

async function setRelations(familyId: string, relations: Family['childRelations'], swapped = false): Promise<void> {
  for (const [child, { father, mother }] of Object.entries(relations ?? {})) {
    const { setChildRelation } = window.api.families
    await setChildRelation(familyId, child, 'father', (swapped ? mother : father) ?? null)
    await setChildRelation(familyId, child, 'mother', (swapped ? father : mother) ?? null)
  }
}

/** Whether a family says nothing: not more than one person in it, and not a word about it. */
async function isEmpty(f: Family): Promise<boolean> {
  const people = [f.husbandId, f.wifeId, ...f.childIds].filter(Boolean)
  if (people.length > 1) return false
  if (f.marriageDate || f.marriagePlace || f.marriageOrder || f.relationship || f.notes) return false
  const [events, witnesses] = await Promise.all([
    window.api.events.forFamily(f.id),
    window.api.witnesses.forOwner('family', f.id)
  ])
  return !events.length && !witnesses.length
}

/**
 * Parts somebody from a family. Nobody is deleted, only the family is when nothing is
 * left in it. It can be undone.
 */
export async function leaveFamily(family: Family, personId: string): Promise<void> {
  const { families } = window.api
  const { id, childRelations, ...was } = family
  const change: FamilyInput = was.childIds.includes(personId)
    ? { childIds: was.childIds.filter((each) => each !== personId) }
    : { [was.wifeId === personId ? 'wifeId' : 'husbandId']: null }
  const gone = (await isEmpty({ ...family, ...change })) && (await families.remove(id))
  if (!gone) await families.update(id, change)
  await refresh()

  const person = useAppStore.getState().peopleById.get(personId)
  const name = (person && fullName(person)) || i18n.t('common.unknown')
  toastUndo(i18n.t('common.unlinked', { name }), async () => {
    if (gone) await families.restore(gone)
    else {
      await families.update(id, was)
      await setRelations(id, childRelations)
    }
    await refresh()
  })
}

/**
 * Deletes a marriage with everything told about it, even one of which only a nameless
 * partner is left. Its people stay. It can be undone.
 */
export async function removeMarriage({ id }: Family): Promise<void> {
  const { families } = window.api
  const gone = await families.remove(id)
  await refresh()
  toastUndo(i18n.t('person.marriageRemoved'), async () => {
    await families.restore(gone)
    await refresh()
  })
}

/** Makes the husband the wife and the wife the husband. It can be undone. */
export async function swapRoles(family: Family): Promise<void> {
  const { families } = window.api
  const { id, husbandId, wifeId, childRelations } = family
  // How a child belongs to either of them goes with the person, not with the role.
  const put = async (couple: FamilyInput, swapped: boolean): Promise<void> => {
    await families.update(id, couple)
    await setRelations(id, childRelations, swapped)
    await refresh()
  }
  await put({ husbandId: wifeId, wifeId: husbandId }, true)
  toastUndo(i18n.t('person.rolesSwapped'), () => put({ husbandId, wifeId }, false))
}
