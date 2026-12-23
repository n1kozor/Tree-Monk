import { useState } from 'react'
import { ChevronDown, ExternalLink, Fingerprint, Network, RefreshCw, Search, TreeDeciduous } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { FsExpandDialog } from '@/components/person/FsExpandDialog'
import { FsIdDialog } from '@/components/person/FsIdDialog'
import { FsPersonSyncDialog } from '@/components/person/FsPersonSyncDialog'
import { Button, type ButtonProps } from '@/components/ui/button'
import { FadeOut } from '@/components/ui/dialog'
import { MenuItems, type MoreItem } from '@/components/ui/more-menu'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useFsAccount } from '@/hooks/useFsAccount'
import { useFsMode } from '@/hooks/useFsMode'
import type { PersonRecord } from '@/hooks/usePersonRecord'
import { canSearchFamilySearch, familySearchPersonUrl, familySearchSearchUrl } from '@/lib/familySearchSearch'
import { ensureFsSession } from '@/lib/fsSession'
import { cn, fullName } from '@/lib/utils'

/**
 * Everything there is to do with somebody at FamilySearch. Opening their page there is
 * what is wanted most, so the button does it at once; the rest is in the menu beside it.
 */
export function FamilySearchMenu({
  record: { person, save },
  size
}: {
  record: PersonRecord
  size: ButtonProps['size']
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const { configured } = useFsAccount()
  const fsTree = useFsMode()
  const [open, setOpen] = useState<'id' | 'update' | 'expand' | null>(null)
  const close = (): void => setOpen(null)

  const page = familySearchPersonUrl(person)
  const go = (url: string | null): void => void (url && window.api.app.openExternal(url))
  /** Fetching needs a sign-in that still lasts. */
  const signedIn = (what: 'update' | 'expand') => async (): Promise<void> => {
    if (await ensureFsSession()) setOpen(what)
  }
  const online = page && fsTree && configured
  const items: (MoreItem | false | '' | null | undefined)[] = [
    page && { icon: ExternalLink, label: t('person.openFamilySearch'), onClick: () => go(page) },
    canSearchFamilySearch(person) && {
      icon: Search,
      label: t('person.searchFamilySearch'),
      onClick: () => go(familySearchSearchUrl(person, i18n.language))
    },
    online && { icon: RefreshCw, label: t('fs.pullBtn'), onClick: signedIn('update') },
    online && { icon: Network, label: t('fsExpand.btn'), onClick: signedIn('expand') },
    { icon: Fingerprint, label: t('person.fsIdEdit'), onClick: () => setOpen('id') }
  ]

  return (
    <>
      <div className="flex">
        {page && (
          <Button
            variant="outline"
            size={size}
            title={t('person.openFamilySearch')}
            onClick={() => go(page)}
            data-testid="person-open-fs"
            className="grow rounded-r-none border-r-0 pr-2.5"
          >
            <TreeDeciduous className="text-primary" />
            FamilySearch
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size={size}
              title={page ? `FamilySearch: ${t('common.more')}` : undefined}
              data-testid="person-fs-menu"
              className={cn(page ? 'rounded-l-none px-2' : 'grow')}
            >
              {!page && (
                <>
                  <TreeDeciduous className="text-primary" />
                  FamilySearch
                </>
              )}
              <ChevronDown className="opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <MenuItems items={items} />
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <FadeOut>
        {open === 'id' && <FsIdDialog id={person.fsId} onSave={(fsId) => save({ fsId })} onClose={close} />}
      </FadeOut>
      <FadeOut>
        {open === 'update' && person.fsId && (
          <FsPersonSyncDialog personId={person.id} fid={person.fsId} onClose={close} />
        )}
      </FadeOut>
      <FadeOut>
        {open === 'expand' && person.fsId && (
          <FsExpandDialog name={fullName(person)} fid={person.fsId} onClose={close} />
        )}
      </FadeOut>
    </>
  )
}
