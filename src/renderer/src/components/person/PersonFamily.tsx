import { useMemo, useState, type ReactNode } from 'react'
import { ArrowLeftRight, Heart, Link2, Pencil, Plus, Trash2, Unlink2, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Family, Person, Sex } from '@shared/types'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { EventDot } from '@/components/common/EventDot'
import { PersonRow } from '@/components/common/PersonRow'
import { kindIcon } from '@/components/families/parts'
import { AddRelativeDialog } from '@/components/person/AddRelativeDialog'
import { ChildRelationDialog, MarriageDialog } from '@/components/person/FamilyDialogs'
import { Members } from '@/components/person/Members'
import { FamilyEvents } from '@/components/person/PersonEvents'
import { AddButton } from '@/components/ui/add-button'
import { Badge } from '@/components/ui/badge'
import { SectionCard } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import { ListRow } from '@/components/ui/list-row'
import { MoreMenu, type MoreItem } from '@/components/ui/more-menu'
import { Notice } from '@/components/ui/notice'
import { useDateFormat } from '@/hooks/useDateFormat'
import { useWitnesses } from '@/hooks/useMemberGroups'
import { closeFamily, type Union } from '@/lib/closeFamily'
import { EVENTS } from '@/lib/eventLook'
import {
  childPlace,
  leaveFamily,
  parentPlace,
  partnerPlace,
  removeMarriage,
  swapRoles,
  type OpenPlace
} from '@/lib/familyEdits'
import { familyKind } from '@/lib/familyStats'
import { useAppStore } from '@/store/useAppStore'
import { fullName } from '@/lib/utils'

/** Somebody can have been adopted, too; but not over and over. */
const MOST_PARENT_PAIRS = 3

const PARENTS = [
  { side: 'husbandId', role: 'relation.father', add: 'person.addFather' },
  { side: 'wifeId', role: 'relation.mother', add: 'person.addMother' }
] as const

/** What the dialogs and menus of the rows below ask for. */
interface Actions {
  open: (personId: string) => void
  add: (place: OpenPlace) => void
  relate: (family: Family, child: Person) => void
  edit: (family: Family) => void
  /** Asks first if children belong to it. */
  removeMarriage: (family: Family) => void
}

function Group({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }): JSX.Element {
  return (
    <section>
      <header className="flex min-h-8 items-center gap-2 pl-3 pr-2">
        <h4 className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground">{title}</h4>
        {aside}
      </header>
      {children}
    </section>
  )
}

/** A place in the family that nobody has taken yet. */
function EmptyPlace({ onClick, children }: { onClick: () => void; children: ReactNode }): JSX.Element {
  return (
    <ListRow onClick={onClick} className="py-1.5 text-muted-foreground hover:text-foreground">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-dashed border-muted-foreground/50">
        <Plus className="h-4 w-4" />
      </span>
      {children}
    </ListRow>
  )
}

/** Says so when a father is a woman or a mother a man, if changing places would help. */
function RolesNotice({ family }: { family: Family }): JSX.Element | null {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const contradicts = (id: string | null, sex: Sex): boolean => {
    const recorded = peopleById.get(id ?? '')?.sex ?? 'U'
    return recorded !== 'U' && recorded !== sex
  }
  const wrong = contradicts(family.husbandId, 'M') || contradicts(family.wifeId, 'F')
  if (!wrong || contradicts(family.husbandId, 'F') || contradicts(family.wifeId, 'M')) return null
  return (
    <Notice className="mx-3 my-1.5">
      {t('person.roleMismatch')}{' '}
      <button type="button" onClick={() => void swapRoles(family)} className="font-semibold underline underline-offset-2">
        {t('person.swapRoles')}
      </button>
    </Notice>
  )
}

/** What can be done about somebody being the child of a couple. */
function useChildItems(actions: Actions): (family: Family, child: Person) => (MoreItem | false)[] {
  const { t } = useTranslation()
  return (family, child) => [
    !!(family.husbandId || family.wifeId) && {
      icon: Link2,
      label: t('childRelation.title'),
      onClick: () => actions.relate(family, child)
    },
    { icon: Unlink2, label: t('person.unlinkParents'), onClick: () => leaveFamily(family, child.id) }
  ]
}

const swapItem = (label: string, family: Family): MoreItem => ({
  icon: ArrowLeftRight,
  label,
  onClick: () => swapRoles(family)
})

function Parents({
  person,
  family,
  title,
  actions
}: {
  person: Person
  /** None while nobody is known. */
  family?: Family
  title: string
  actions: Actions
}): JSX.Element {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const childItems = useChildItems(actions)
  return (
    <Group
      title={title}
      aside={
        family && (
          <MoreMenu
            items={[
              !!(family.husbandId || family.wifeId) && swapItem(t('person.swapRoles'), family),
              ...childItems(family, person)
            ]}
          />
        )
      }
    >
      {PARENTS.map(({ side, role, add }) => {
        const parent = peopleById.get(family?.[side] ?? '')
        if (!parent)
          return (
            <EmptyPlace key={side} onClick={() => actions.add(parentPlace(person.id, side, family?.id))}>
              {t(add)}
            </EmptyPlace>
          )
        const relation = family?.childRelations?.[person.id]?.[side === 'husbandId' ? 'father' : 'mother']
        return (
          <PersonRow key={side} person={parent} note={t(role)} onOpen={() => actions.open(parent.id)}>
            {relation && <Badge tone="time">{t(`parentRelation.${relation}`)}</Badge>}
          </PersonRow>
        )
      })}
      {family && <RolesNotice family={family} />}
    </Group>
  )
}

/** Whether a child is theirs in another way than by birth, and whose. */
function ChildBadges({ family, child }: { family: Family; child: Person }): JSX.Element | null {
  const { t } = useTranslation()
  const { father, mother } = family.childRelations?.[child.id] ?? {}
  if (father && father === mother) return <Badge tone="time">{t(`childRelation.${father}`)}</Badge>
  return (
    <>
      {father && <Badge tone="time">{`${t('relation.father')}: ${t(`parentRelation.${father}`)}`}</Badge>}
      {mother && <Badge tone="time">{`${t('relation.mother')}: ${t(`parentRelation.${mother}`)}`}</Badge>}
    </>
  )
}

function Couple({ person, union, actions }: { person: Person; union: Union; actions: Actions }): JSX.Element {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  const childItems = useChildItems(actions)
  const { family, partner, children } = union
  const witnesses = useWitnesses('family', family.id)
  const ordinal =
    family.marriageOrder && t('person.marriageOrdinal', { count: family.marriageOrder, ordinal: true })
  const facts = [
    family.relationship ? t(`relationship.${family.relationship}`) : !ordinal && t('relationship.married'),
    ordinal,
    family.marriageDate ? formatDate(family.marriageDate) : !family.marriagePlace && t('families.noDate'),
    family.marriagePlace
  ]
  const editItem = { icon: Pencil, label: t('person.marriageDetails'), onClick: () => actions.edit(family) }
  const removeItem = {
    icon: Trash2,
    label: t('person.removeMarriage'),
    onClick: () => actions.removeMarriage(family),
    danger: true
  }
  return (
    <div>
      {partner ? (
        <PersonRow
          person={partner}
          note={t(family.husbandId === partner.id ? 'relation.husband' : 'relation.wife')}
          onOpen={() => actions.open(partner.id)}
        >
          <MoreMenu
            items={[
              editItem,
              swapItem(t('person.swapRoles'), family),
              { icon: Unlink2, label: t('person.unlinkSpouse'), onClick: () => leaveFamily(family, partner.id) },
              !family.childIds.length && removeItem
            ]}
          />
        </PersonRow>
      ) : (
        <div data-testid="nameless-partner" className="flex items-center gap-1 pr-2">
          <div className="min-w-0 flex-1">
            <EmptyPlace onClick={() => actions.add(partnerPlace(person, family))}>{t('person.addSpouse')}</EmptyPlace>
          </div>
          <MoreMenu items={[editItem, removeItem]} />
        </div>
      )}
      <RolesNotice family={family} />

      <ListRow onClick={() => actions.edit(family)} title={t('person.marriageDetails')} className="group items-start py-1.5">
        <span className="grid w-9 shrink-0 place-items-center">
          <EventDot
            icon={kindIcon(family.relationship)}
            color={familyKind(family) === 'other' ? EVENTS.death.color : EVENTS.marriage.color}
          />
        </span>
        <span className="min-w-0 flex-1 pt-1 leading-5">
          {facts.filter(Boolean).join(' · ')}
          {family.notes && (
            <span className="block whitespace-pre-wrap text-xs leading-5 text-muted-foreground">{family.notes}</span>
          )}
        </span>
        <Pencil className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
      </ListRow>
      <div className="flex flex-wrap gap-y-1.5 pl-[3.75rem] pr-2">
        <Members group={witnesses} />
        <FamilyEvents familyId={family.id} />
      </div>

      <Group
        title={children.length ? `${t('person.children')} · ${children.length}` : t('families.noChildren')}
        aside={
          <AddButton onClick={() => actions.add(childPlace(person, family))}>{t('person.addChild')}</AddButton>
        }
      >
        {children.map((child) => (
          <PersonRow key={child.id} person={child} onOpen={() => actions.open(child.id)}>
            <ChildBadges family={family} child={child} />
            <MoreMenu
              items={childItems(family, child)}
              className="opacity-0 focus-visible:opacity-100 group-hover/row:opacity-100 data-[state=open]:opacity-100"
            />
          </PersonRow>
        ))}
      </Group>
    </div>
  )
}

/**
 * Whom somebody belongs to, in two cards: parents, brothers and sisters; partners and
 * children. Everybody is added, opened and parted here. Mount it anew for each person.
 */
export function PersonFamily({ person }: { person: Person }): JSX.Element {
  const { t } = useTranslation()
  const families = useAppStore((s) => s.families)
  const peopleById = useAppStore((s) => s.peopleById)
  const selectPerson = useAppStore((s) => s.selectPerson)
  const [adding, setAdding] = useState<OpenPlace | null>(null)
  const [editing, setEditing] = useState<Family | null>(null)
  const [relating, setRelating] = useState<{ family: Family; child: Person } | null>(null)
  const [removing, setRemoving] = useState<Family | null>(null)
  /** Room for another pair of parents, until one of them is known. */
  const [morePairs, setMorePairs] = useState(false)

  const { bornInto, siblings, half, unions } = useMemo(
    () => closeFamily(person.id, families, peopleById),
    [person.id, families, peopleById]
  )
  const actions: Actions = {
    open: selectPerson,
    add: setAdding,
    relate: (family, child) => setRelating({ family, child }),
    edit: setEditing,
    removeMarriage: (family) => (family.childIds.length ? setRemoving(family) : void removeMarriage(family))
  }
  const pairs: (Family | undefined)[] = [...bornInto, ...(morePairs || !bornInto.length ? [undefined] : [])]
  const people = (list: readonly Person[]): JSX.Element[] =>
    list.map((p) => <PersonRow key={p.id} person={p} onOpen={() => selectPerson(p.id)} />)

  return (
    <>
      <SectionCard icon={Users} title={t('person.parentsAndSiblings')} bodyClassName="space-y-3 px-2 pb-3">
        {pairs.map((family, i) => (
          <Parents
            key={family?.id ?? 'open'}
            person={person}
            family={family}
            title={pairs.length > 1 ? `${t('person.parents')} · ${i + 1}.` : t('person.parents')}
            actions={actions}
          />
        ))}
        {pairs.length < MOST_PARENT_PAIRS && !pairs.includes(undefined) && (
          <div className="!mt-0 pl-[3.125rem]">
            <AddButton onClick={() => setMorePairs(true)}>{t('person.addParentPair')}</AddButton>
          </div>
        )}
        {siblings.length > 0 && (
          <Group title={`${t('person.siblings')} · ${siblings.length}`}>{people(siblings)}</Group>
        )}
        {half.map(({ family, otherParent, children }) => (
          <Group
            key={family.id}
            title={`${t('person.halfSiblings')} · ${children.length} – ${
              otherParent ? fullName(otherParent) : t('common.unknown')
            }`}
          >
            {people(children)}
          </Group>
        ))}
      </SectionCard>

      <SectionCard
        icon={Heart}
        tone="family"
        title={t('person.spousesAndChildren')}
        note={!unions.length && t('person.noFamily')}
        aside={
          <div className="flex">
            <AddButton onClick={() => setAdding(partnerPlace(person))}>{t('person.addSpouse')}</AddButton>
            {!unions.length && (
              <AddButton onClick={() => setAdding(childPlace(person))}>{t('person.addChild')}</AddButton>
            )}
          </div>
        }
        bodyClassName="divide-y divide-border/60 px-2 pb-3 [&>*]:py-3 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0"
      >
        {unions.map((union) => (
          <Couple key={union.family.id} person={person} union={union} actions={actions} />
        ))}
        {unions.length > 0 && (
          <div>
            <AddButton onClick={() => setAdding(childPlace(person))}>{t('person.addChildElsewhere')}</AddButton>
          </div>
        )}
      </SectionCard>

      <FadeOut>
        {adding && (
          <AddRelativeDialog
            place={adding}
            onAdded={(id) => {
              setMorePairs(false)
              // A partner or a child is somebody to write about next; the parents are
              // more often added one after the other.
              if (adding.kind === 'partner' || adding.kind === 'child') selectPerson(id)
            }}
            onClose={() => setAdding(null)}
          />
        )}
      </FadeOut>
      <FadeOut>
        {editing && (
          <MarriageDialog
            family={editing}
            couple={[editing.husbandId, editing.wifeId]
              .map((id) => {
                const partner = peopleById.get(id ?? '')
                return partner ? fullName(partner) : t('common.unknown')
              })
              .join(' & ')}
            onClose={() => setEditing(null)}
          />
        )}
      </FadeOut>
      <FadeOut>{relating && <ChildRelationDialog {...relating} onClose={() => setRelating(null)} />}</FadeOut>
      <FadeOut>
        {removing && (
          <ConfirmDialog
            open
            onOpenChange={(open) => !open && setRemoving(null)}
            title={t('person.removeMarriage')}
            confirmLabel={t('common.delete')}
            onConfirm={() => void removeMarriage(removing)}
          >
            <p>{t('person.marriageChildren', { count: removing.childIds.length, name: fullName(person) || t('common.unknown') })}</p>
            <p>{t('delete.undoHint')}</p>
          </ConfirmDialog>
        )}
      </FadeOut>
    </>
  )
}
