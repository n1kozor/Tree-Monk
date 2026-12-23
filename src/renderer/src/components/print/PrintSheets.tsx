import { Fragment, type ReactNode } from 'react'
import { Content, Portal, Title } from '@radix-ui/react-dialog'
import { Printer, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { dateSortKey } from '@shared/dates'
import type { EventRecord, Occupation, Person } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { useOtherNames } from '@/components/person/PersonAliases'
import { Button } from '@/components/ui/button'
import { Dialog, DialogOverlay, takeFocus } from '@/components/ui/dialog'
import { IconTile } from '@/components/ui/icon-tile'
import { useDateFormat, usePeriodFormat } from '@/hooks/useDateFormat'
import { usePersonData } from '@/hooks/usePersonData'
import { closeFamily, type CloseFamily, type Union } from '@/lib/closeFamily'
import { eventTypeName } from '@/lib/eventType'
import { fullName, lifeYears } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

/*
 * One person or one family on paper. The page is white in the dark theme, too, and
 * looks the way it comes out of the printer (print rules: index.css).
 */

const nameOf = (person?: Person): string => (person && fullName(person)) || '—'
const withYears = (person?: Person): string | undefined =>
  person && [nameOf(person), lifeYears(person) && `(${lifeYears(person)})`].filter(Boolean).join(' ')
const joined = (...parts: (string | null | undefined | false)[]): string => parts.filter(Boolean).join(' · ')

function useCloseFamily(personId: string): CloseFamily {
  const families = useAppStore((s) => s.families)
  const peopleById = useAppStore((s) => s.peopleById)
  return closeFamily(personId, families, peopleById)
}

function Sheet({
  kind,
  person,
  onClose,
  children
}: {
  kind: string
  person: Person
  onClose: () => void
  children: ReactNode
}): JSX.Element {
  const { t } = useTranslation()
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      {/* Out of the side panel, whose glass would otherwise be what "fixed" refers to
          and clip both the preview and the print. */}
      <Portal>
        <DialogOverlay className="print-sheet-overlay z-[200] overflow-y-auto px-4 pb-8">
          <Content
            aria-describedby={undefined}
            onOpenAutoFocus={takeFocus}
            className="print-area mx-auto w-full max-w-[820px] outline-none"
          >
            <div className="no-print sticky top-0 z-10 py-4">
              <div className="glass-strong flex items-center gap-3 rounded-2xl py-2.5 pl-4 pr-2.5">
                <IconTile icon={Printer} size="sm" />
                <Title className="min-w-0 flex-1 truncate text-sm font-semibold">
                  {kind} · {nameOf(person)}
                </Title>
                <Button variant="outline" onClick={onClose}>
                  <X />
                  {t('common.close')}
                </Button>
                <Button onClick={() => window.print()}>
                  <Printer />
                  {t('print.print')}
                </Button>
              </div>
            </div>
            <article className="print-sheet-content rounded-lg bg-white p-6 text-[13px] leading-5 text-neutral-900 shadow-2xl [overflow-wrap:anywhere] sm:p-12">
              <header className="mb-6 flex items-center gap-5 border-b border-neutral-300 pb-5">
                {person.profilePhotoId && (
                  <PersonAvatar
                    personId={person.id}
                    name={fullName(person)}
                    sex={person.sex}
                    className="h-20 w-20 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <p className="text-xs text-neutral-500">{kind}</p>
                  <h1 className="text-2xl font-semibold leading-8">{nameOf(person)}</h1>
                  <p className="tabular-nums text-neutral-600">{lifeYears(person)}</p>
                </div>
              </header>
              {children}
              <footer className="mt-8 border-t border-neutral-200 pt-2 text-[11px] text-neutral-400">TreeMonk</footer>
            </article>
          </Content>
        </DialogOverlay>
      </Portal>
    </Dialog>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section className="mb-5">
      <h2 className="mb-1.5 font-semibold text-teal-700">{title}</h2>
      {children}
    </section>
  )
}

/** What is known, line by line; what is not takes no room. */
function Facts({ of }: { of: [label: string, value?: string | null | false][] }): JSX.Element {
  return (
    <dl className="grid grid-cols-[9rem_minmax(0,1fr)] gap-x-4 gap-y-1">
      {of.map(
        ([label, value], i) =>
          value && (
            <Fragment key={i}>
              <dt className="text-neutral-500">{label}</dt>
              <dd className="whitespace-pre-wrap">{value}</dd>
            </Fragment>
          )
      )}
    </dl>
  )
}

function Children({ people }: { people: readonly Person[] }): JSX.Element {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  return (
    <table className="print-sheet-children mt-3 w-full table-fixed border-collapse">
      <colgroup>
        <col className="w-[6%]" />
        <col className="w-[34%]" />
        <col className="w-[30%]" />
        <col className="w-[30%]" />
      </colgroup>
      <thead>
        <tr className="border-b border-neutral-300 text-left text-xs text-neutral-500 [&>th]:py-1 [&>th]:font-medium">
          <th />
          <th>{t('print.children')}</th>
          <th>{t('person.birth')}</th>
          <th>{t('person.death')}</th>
        </tr>
      </thead>
      <tbody>
        {people.map((child, i) => (
          <tr key={child.id} className="border-b border-neutral-200 align-top [&>td]:py-1">
            <td className="tabular-nums text-neutral-500">{i + 1}.</td>
            <td>{nameOf(child)}</td>
            <td>{joined(formatDate(child.birthDate), child.birthPlace)}</td>
            <td>{joined(formatDate(child.deathDate), child.deathPlace)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** "Marriage", or what else it was; with a number where there were several. */
function useUnionTitle(unions: readonly Union[]): (union: Union) => string {
  const { t } = useTranslation()
  return (union) => {
    const { relationship } = union.family
    const kind = t(relationship ? `relationship.${relationship}` : 'print.union')
    return unions.length > 1 ? `${unions.indexOf(union) + 1}. ${kind}` : kind
  }
}

/** Everything about one person that fits on a sheet or two. */
export function PersonSheetDialog({ personId, onClose }: { personId: string; onClose: () => void }): JSX.Element | null {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  const period = usePeriodFormat()
  const peopleById = useAppStore((s) => s.peopleById)
  const { bornInto, unions } = useCloseFamily(personId)
  const unionTitle = useUnionTitle(unions)
  const otherNames = useOtherNames(personId)
  const occupations = usePersonData<Occupation[]>(() => window.api.occupations.listForPerson(personId), [], personId)
  const events = usePersonData<EventRecord[]>(() => window.api.events.forPerson(personId), [], personId)

  const person = peopleById.get(personId)
  if (!person) return null
  const [parents] = bornInto
  const vital = (date: string | null, place: string | null): string => joined(formatDate(date), place)
  /** One day, or from one to another. */
  const when = (from: string | null, to: string | null): string => (to ? period(from, to) : formatDate(from))
  const [father, mother] = [parents?.husbandId, parents?.wifeId].map((id) => withYears(peopleById.get(id ?? '')))

  return (
    <Sheet kind={t('print.personSheet')} person={person} onClose={onClose}>
      <Block title={t('print.vitals')}>
        <Facts
          of={[
            [t('person.sex'), person.sex !== 'U' && t(person.sex === 'M' ? 'sex.male' : 'sex.female')],
            [t('person.aliases'), otherNames.join(', ')],
            [t('person.birth'), vital(person.birthDate, person.birthPlace)],
            [t('person.christening'), vital(person.christeningDate, person.christeningPlace)],
            [t('person.death'), vital(person.deathDate, person.deathPlace)],
            [t('person.burial'), vital(person.burialDate, person.burialPlace)],
            [t('person.religion'), person.religion],
            [
              t('person.occupation'),
              occupations
                .map((o) => [o.title, (o.startDate || o.endDate) && `(${period(o.startDate, o.endDate)})`])
                .map((words) => words.filter(Boolean).join(' '))
                .join('\n')
            ]
          ]}
        />
      </Block>
      {(father || mother) && (
        <Block title={t('print.parents')}>
          <Facts
            of={[
              [t('relation.father'), father],
              [t('relation.mother'), mother]
            ]}
          />
        </Block>
      )}
      {unions.map((union) => (
        <Block key={union.family.id} title={unionTitle(union)}>
          <Facts
            of={[
              [t('relation.spouse'), withYears(union.partner)],
              [t('person.marriage'), vital(union.family.marriageDate, union.family.marriagePlace)]
            ]}
          />
          {union.children.length > 0 && <Children people={union.children} />}
        </Block>
      ))}
      {events.length > 0 && (
        <Block title={t('print.events')}>
          <Facts
            of={[...events]
              .sort((a, b) => dateSortKey(a.date) - dateSortKey(b.date))
              .map((e) => [eventTypeName(t, e.type), joined(when(e.date, e.endDate), e.place, e.value, e.note) || '—'])}
          />
        </Block>
      )}
      {person.notes && (
        <Block title={t('person.notes')}>
          <p className="whitespace-pre-wrap">{person.notes}</p>
        </Block>
      )}
    </Sheet>
  )
}

/** Somebody's couples with their children. On paper each starts on a page of its own. */
export function FamilySheetDialog({ personId, onClose }: { personId: string; onClose: () => void }): JSX.Element | null {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  const peopleById = useAppStore((s) => s.peopleById)
  const { unions } = useCloseFamily(personId)
  const unionTitle = useUnionTitle(unions)

  const person = peopleById.get(personId)
  if (!person) return null
  const half = (id: string | null, role: string): JSX.Element => {
    const partner = peopleById.get(id ?? '')
    return (
      <div className="min-w-0 rounded-lg border border-neutral-300 p-4">
        <p className="text-xs text-neutral-500">{role}</p>
        <p className="mb-2 text-base font-semibold">{nameOf(partner)}</p>
        <Facts
          of={[
            [t('person.birth'), joined(formatDate(partner?.birthDate), partner?.birthPlace)],
            [t('person.death'), joined(formatDate(partner?.deathDate), partner?.deathPlace)]
          ]}
        />
      </div>
    )
  }

  return (
    <Sheet kind={t('print.familySheet')} person={person} onClose={onClose}>
      {!unions.length && <p className="text-neutral-500">{t('print.noFamily')}</p>}
      {unions.map((union, i) => {
        const { husbandId, wifeId, marriageDate, marriagePlace } = union.family
        return (
          <div key={union.family.id} className={i > 0 ? 'mt-10 print:mt-0 print:break-before-page' : undefined}>
            <Block title={unionTitle(union)}>
              <div className="print-sheet-parents mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2 [&_dl]:grid-cols-[5.5rem_minmax(0,1fr)]">
                {half(husbandId, t('relation.husband'))}
                {half(wifeId, t('relation.wife'))}
              </div>
              <Facts of={[[t('person.marriage'), joined(formatDate(marriageDate), marriagePlace)]]} />
              {union.children.length > 0 && <Children people={union.children} />}
            </Block>
          </div>
        )
      })}
    </Sheet>
  )
}
