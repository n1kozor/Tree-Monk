import { useTranslation } from 'react-i18next'
import { FsTreeIcon } from '@/components/common/FsBrand'
import { TONES } from '@/components/ui/icon-tile'
import { useFsSession } from '@/hooks/useFsSession'
import { requestFsSignIn } from '@/lib/fsSession'

const PILL = 'flex h-8 shrink-0 items-center gap-2 rounded-lg px-2.5 text-xs font-medium'

/**
 * Shown while a FamilySearch tree is open: either that the connection is alive,
 * or a button that leads to signing in again. Other trees, and builds without a
 * FamilySearch key, never see it.
 */
export function FamilySearchState(): JSX.Element | null {
  const { t } = useTranslation()
  const session = useFsSession()

  if (session === 'ok') {
    return (
      <span title={t('fs.connected')} className={`${PILL} bg-emerald-500/10 text-emerald-700 dark:text-emerald-400`}>
        {/* The official mosaic tree, whole at 16×16: the brand guide allows it for
            the state of the FamilySearch connection. */}
        <FsTreeIcon size={16} />
        <span className="hidden xl:inline">FamilySearch</span>
      </span>
    )
  }
  if (session === 'expired') {
    return (
      <button
        type="button"
        onClick={requestFsSignIn}
        title={t('fs.sessionModalTitle')}
        className={`${PILL} ${TONES.time} transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        {t('fs.sessionBadgeExpired')}
      </button>
    )
  }
  return null
}
