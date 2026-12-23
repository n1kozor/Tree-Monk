import { useTranslation } from 'react-i18next'
import { AlertTriangle } from 'lucide-react'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { PersonPopover } from '@/components/common/PersonField'
import { PickerButton } from '@/components/layout/PickerButton'
import { Button } from '@/components/ui/button'
import { cn, fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

/**
 * The person the tree is looked at from ("me"): kinship, bloodline and the
 * pedigree start there. Without one the button turns amber, because half of the
 * pages cannot say much until somebody is chosen.
 */
export function RootSwitcher(): JSX.Element | null {
  const { t } = useTranslation()
  const empty = useAppStore((s) => s.people.length === 0)
  const root = useAppStore((s) => (s.defaultRootId ? s.peopleById.get(s.defaultRootId) : undefined))
  const setDefaultRoot = useAppStore((s) => s.setDefaultRoot)

  // An empty tree has nobody to start from.
  if (empty) return null

  return (
    <PersonPopover
      value={root?.id}
      onPick={(id) => void setDefaultRoot(id)}
      footer={
        root && (
          <Button
            variant="ghost"
            size="sm"
            className="w-full text-muted-foreground"
            onClick={() => void setDefaultRoot(null)}
          >
            {t('nav.clearStartPerson')}
          </Button>
        )
      }
    >
      <PickerButton
        title={t('nav.startPersonHint')}
        caption={t('nav.startPerson')}
        className={cn(
          'max-w-[11rem] xl:max-w-[15rem]',
          !root && 'border-amber-500/60 bg-amber-500/10 text-amber-700 hover:border-amber-500 dark:text-amber-300'
        )}
        lead={
          root ? (
            <PersonAvatar personId={root.id} name={fullName(root)} sex={root.sex} className="h-7 w-7" />
          ) : (
            <AlertTriangle className="h-5 w-5 shrink-0" />
          )
        }
      >
        {root ? fullName(root) : t('nav.noStartPerson')}
      </PickerButton>
    </PersonPopover>
  )
}
