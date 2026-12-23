import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { leaveFsMode } from '@/lib/fsMode'
import { FS_AUTH_CHANGED_EVENT } from '@/lib/fsSession'

interface FsAccount {
  /** Whether this build can reach FamilySearch at all. */
  configured: boolean
  signedIn: boolean
}

/**
 * The FamilySearch account, and signing in and out of it. A sign-in lasts a day, so
 * the state is looked at again whenever the window gets the focus back (at most once
 * a minute), and after every sign-in and sign-out, wherever it was done.
 */
export function useFsAccount(): Partial<FsAccount> & {
  busy: boolean
  /** Opens FamilySearch's own page in the browser; true once somebody is signed in. */
  signIn: () => Promise<boolean>
  signOut: () => Promise<void>
} {
  const { t, i18n } = useTranslation()
  const [account, setAccount] = useState<Partial<FsAccount>>({})
  const [busy, setBusy] = useState(false)

  const check = useCallback(async (): Promise<void> => {
    try {
      const configured = await window.api.familysearch.configured()
      setAccount({ configured, signedIn: configured && (await window.api.familysearch.signedIn()) })
    } catch {
      /* not answered this time: what was known stays */
    }
  }, [])

  useEffect(() => {
    void check()
    let last = 0
    const onFocus = (): void => {
      if (Date.now() - last < 60_000) return
      last = Date.now()
      void check()
    }
    const onChange = (): void => void check()
    window.addEventListener('focus', onFocus)
    window.addEventListener(FS_AUTH_CHANGED_EVENT, onChange)
    return () => {
      window.removeEventListener('focus', onFocus)
      window.removeEventListener(FS_AUTH_CHANGED_EVENT, onChange)
    }
  }, [check])

  const signIn = async (): Promise<boolean> => {
    setBusy(true)
    try {
      const { ok, error } = await window.api.familysearch.login(i18n.language)
      if (ok) {
        toast.success(t('fs.loginOk'))
        window.dispatchEvent(new Event(FS_AUTH_CHANGED_EVENT))
      } else if (error !== 'CANCELLED') {
        toast.error(t(error === 'NO_CLIENT_ID' ? 'fs.noClientId' : 'fs.loginFailed'))
      }
      return ok
    } finally {
      setBusy(false)
    }
  }

  const signOut = async (): Promise<void> => {
    await window.api.familysearch.signOut()
    await leaveFsMode()
    window.dispatchEvent(new Event(FS_AUTH_CHANGED_EVENT))
    toast.success(t('fs.signedOutToast'))
  }

  return { ...account, busy, signIn, signOut }
}
