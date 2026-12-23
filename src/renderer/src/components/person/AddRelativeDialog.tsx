import { useTranslation } from 'react-i18next'
import { RelativeDialog } from '@/components/person/RelativeDialog'
import { takePlace, type OpenPlace } from '@/lib/familyEdits'
import { useAppStore } from '@/store/useAppStore'

const TITLES: Record<OpenPlace['kind'], string> = {
  father: 'person.addFather',
  mother: 'person.addMother',
  partner: 'person.addSpouseTitle',
  child: 'person.addChildTitle'
}

/** Fills an open place in a family. */
export function AddRelativeDialog({
  place,
  onAdded,
  onClose
}: {
  place: OpenPlace
  onAdded?: (personId: string) => void
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const families = useAppStore((s) => s.families)
  const { kind, side } = place
  const { husbandId, wifeId, childIds = [] } = families.find((f) => f.id === place.familyId) ?? place.beside

  const surnameOf = (id?: string | null): string => (id && peopleById.get(id)?.surname) || ''
  // Children bear their father's name as a rule; so does the father of a child.
  const surname =
    kind === 'child'
      ? surnameOf(husbandId) || surnameOf(wifeId)
      : kind === 'father'
        ? surnameOf(place.beside.childIds?.[0])
        : ''

  // Nobody takes two places in a family, and nobody marries the same person twice.
  const taken = new Set([husbandId, wifeId, ...childIds].filter((id): id is string => !!id))
  if (kind === 'partner') {
    const person = husbandId ?? wifeId
    for (const f of families) {
      if (f.husbandId === person && f.wifeId) taken.add(f.wifeId)
      if (f.wifeId === person && f.husbandId) taken.add(f.husbandId)
    }
  }

  return (
    <RelativeDialog
      title={t(TITLES[kind])}
      surname={surname}
      sex={side === 'husbandId' ? 'M' : side === 'wifeId' ? 'F' : 'U'}
      lockSex={kind === 'father' || kind === 'mother'}
      withMarriage={kind === 'partner'}
      withRelation={kind === 'child'}
      exclude={taken}
      onPick={async (id, details) => {
        await takePlace(place, id, details)
        onAdded?.(id)
      }}
      onClose={onClose}
    />
  )
}
