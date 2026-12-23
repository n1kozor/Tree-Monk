import { useFsAccount } from './useFsAccount'
import { useFsMode } from './useFsMode'

export type FsSessionStatus = 'ok' | 'expired' | null

/**
 * The FamilySearch session of a FamilySearch tree: 'ok' while the (24h) sign-in is
 * alive, 'expired' when a new one is needed, null when it does not apply — in every
 * other tree, and in a build without a FamilySearch key.
 */
export function useFsSession(): FsSessionStatus {
  const fsMode = useFsMode()
  const { configured, signedIn } = useFsAccount()
  if (!fsMode || !configured) return null
  return signedIn ? 'ok' : 'expired'
}
