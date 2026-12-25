import { useState } from 'react'
import {
  BadgeCheck,
  ChevronDown,
  GitFork,
  Globe2,
  Landmark,
  MapPin,
  Network,
  Printer,
  Route,
  Search,
  Trash2,
  Users
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { Person } from '@shared/types'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { FamilySearchMenu } from '@/components/person/FamilySearchMenu'
import { FamilySheetDialog, PersonSheetDialog } from '@/components/print/PrintSheets'
import { NewPartDialog } from '@/components/tree/NewPartDialog'
import { Button, type ButtonProps } from '@/components/ui/button'
import { FadeOut } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { MenuItems, MoreMenu } from '@/components/ui/more-menu'
import { usePersonData } from '@/hooks/usePersonData'
import type { PersonRecord } from '@/hooks/usePersonRecord'
import { findPin, pinUp, showPin, type Pin } from '@/lib/boardPins'
import { toastUndo } from '@/lib/toastUndo'
import { cn, fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useAtlasSettings, type AtlasBasemap } from '@/store/useAtlasSettings'

/** Asks before somebody is deleted, and says what goes with them. */
function DeletePersonDialog({
  person,
  pinned,
  onClose
}: {
  person: Person
  /** Whether they are on an investigation board. */
  pinned: boolean
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const families = useAppStore((s) => s.families)
  const documents = useAppStore((s) => s.documents.filter((d) => d.personIds.includes(person.id)).length)
  const couples = families.filter((f) => f.husbandId === person.id || f.wifeId === person.id).length
  const goes = [
    couples > 0 && t('delete.itemMarriages', { count: couples }),
    families.some((f) => f.childIds.includes(person.id)) && t('delete.itemChild'),
    documents > 0 && t('delete.itemDocs', { count: documents }),
    pinned && t('delete.itemBoard')
  ].filter(Boolean)

  const remove = async (): Promise<void> => {
    const { refreshAll, selectPerson } = useAppStore.getState()
    const record = await window.api.people.remove(person.id)
    // Closes their page as well.
    await refreshAll()
    if (useAppStore.getState().selectedPersonId === person.id) selectPerson(null)
    if (!record) return
    toastUndo(t('delete.personDeleted', { name: fullName(person) }), async () => {
      await window.api.people.restore(record)
      await refreshAll()
    })
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('delete.personTitle', { name: fullName(person) })}
      confirmLabel={t('common.delete')}
      onConfirm={() => void remove()}
    >
      {goes.length > 0 && (
        <>
          <p>{t('delete.personConsequence')}</p>
          <ul className="my-2 list-disc space-y-1 pl-5 text-foreground">
            {goes.map((what) => (
              <li key={String(what)}>{what}</li>
            ))}
          </ul>
        </>
      )}
      <p>{t('delete.undoHint')}</p>
    </ConfirmDialog>
  )
}

/** Marks a record as checked against its sources; green once it is. */
export function VerifiedButton({
  record: { person, save },
  size = 'default'
}: {
  record: PersonRecord
  size?: ButtonProps['size']
}): JSX.Element {
  const { t } = useTranslation()
  const label = t(person.verified ? 'person.verifiedOn' : 'person.markVerified')
  return (
    <Button
      variant="outline"
      size={size}
      title={label}
      aria-label={label}
      aria-pressed={!!person.verified}
      onClick={() => void save({ verified: !person.verified })}
      className={cn(person.verified && 'border-transparent bg-emerald-600 text-white hover:bg-emerald-700 hover:text-white')}
    >
      <BadgeCheck />
      {/* In a narrow window the sign has to do. */}
      {size !== 'icon' && <span className="hidden xl:inline">{label}</span>}
    </Button>
  )
}

/** Whatever else can be done with somebody. */
export function PersonMenu({ person, className }: { person: Person; className?: string }): JSX.Element {
  const { t } = useTranslation()
  const changed = useAppStore((s) => s.bumpPersonSync)
  const pin = usePersonData<Pin | null>(() => findPin(person.id), null, person.id)
  const [open, setOpen] = useState<'person' | 'family' | 'part' | 'delete' | null>(null)
  const close = (): void => setOpen(null)

  const onBoard = async (): Promise<void> => {
    // Looked up once more: the card may have been taken off since.
    const found = await findPin(person.id)
    if (found) return showPin(found)
    const pinned = await pinUp(person)
    changed()
    toast.success(t('person.addedToBoard'), {
      action: { label: t('common.show'), onClick: () => showPin(pinned) }
    })
  }

  return (
    <>
      <MoreMenu
        className={cn('h-9 w-9 rounded-xl', className)}
        items={[
          { icon: Search, label: t(pin ? 'person.onBoard' : 'person.addToBoard'), onClick: onBoard },
          { icon: Printer, label: t('print.personSheet'), onClick: () => setOpen('person') },
          { icon: Users, label: t('print.familySheet'), onClick: () => setOpen('family') },
          { icon: GitFork, label: t('part.fromHere'), onClick: () => setOpen('part') },
          { icon: Trash2, label: t('common.delete'), onClick: () => setOpen('delete'), danger: true }
        ]}
      />
      <FadeOut>{open === 'person' && <PersonSheetDialog personId={person.id} onClose={close} />}</FadeOut>
      <FadeOut>{open === 'family' && <FamilySheetDialog personId={person.id} onClose={close} />}</FadeOut>
      <FadeOut>{open === 'part' && <NewPartDialog personId={person.id} onClose={close} />}</FadeOut>
      <FadeOut>{open === 'delete' && <DeletePersonDialog person={person} pinned={!!pin} onClose={close} />}</FadeOut>
    </>
  )
}

/** Where one can go from somebody. */
export function PersonActions({
  record,
  size = 'default'
}: {
  record: PersonRecord
  size?: 'default' | 'sm'
}): JSX.Element {
  const { t } = useTranslation()
  const { person } = record
  const focusPersonTree = useAppStore((s) => s.focusPersonTree)
  const openPersonOnMap = useAppStore((s) => s.openPersonOnMap)
  const openKinship = useAppStore((s) => s.openKinship)
  const start = useAppStore((s) => s.peopleById.get(s.defaultRootId ?? s.treeRootId ?? ''))
  // A place is best found on a map of its own time. The historical one stops at the
  // year of birth; the other must not go on stopping there.
  const onMap = (basemap: AtlasBasemap) => (): void => {
    useAtlasSettings.getState().set(basemap === 'historical' ? { basemap } : { basemap, yearFrom: null, yearTo: null })
    openPersonOnMap(person.id)
  }
  return (
    <>
      <Button variant="outline" size={size} title={t('person.showTree')} onClick={() => focusPersonTree(person.id)}>
        <Network className="text-primary" />
        {t('person.treeShort')}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size={size} title={t('person.showOnMap')}>
            <MapPin className="text-primary" />
            {t('person.mapShort')}
            <ChevronDown className="opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <MenuItems
            items={[
              { icon: Landmark, label: t('person.showOnMapHistorical'), onClick: onMap('historical') },
              { icon: Globe2, label: t('person.showOnMapModern'), onClick: onMap('auto') }
            ]}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      {start && start.id !== person.id && (
        <Button
          variant="outline"
          size={size}
          title={t('person.howRelated', { name: fullName(start) })}
          onClick={() => openKinship(person.id)}
        >
          <Route className="text-primary" />
          {t('person.kinshipShort')}
        </Button>
      )}
      <FamilySearchMenu record={record} size={size} />
    </>
  )
}
