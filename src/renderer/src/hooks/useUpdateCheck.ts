import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { UpdateInfo } from '@shared/types'

/** Look for a newer release at most this often while the program runs… */
const RECHECK_MS = 6 * 60 * 60 * 1000
/** …and on coming back to it only if the last look was longer ago than this. */
const FOCUS_RECHECK_MS = 60 * 60 * 1000
/** The latest version that was already announced on its own (localStorage). */
const SEEN_KEY = 'treemonk.update.seen'

interface UpdateState {
  /** The running version; empty until it is known. */
  version: string
  info: UpdateInfo | null
  checking: boolean
  /** Look now, and say so when there is nothing newer. */
  checkNow: () => void
}

/**
 * The running version, and whether there is a newer one. `onNew` is called once
 * for every new version, the first time it is seen.
 *
 * Microsoft Store builds are kept up to date by the Store: for them `info.store`
 * is set and there is nothing to look for.
 */
export function useUpdateCheck(onNew: () => void): UpdateState {
  const { t } = useTranslation()
  const [version, setVersion] = useState('')
  const [info, setInfo] = useState<UpdateInfo | null>(null)
  const [checking, setChecking] = useState(false)
  const lastCheck = useRef(0)
  const announce = useRef(onNew)
  announce.current = onNew

  const check = useCallback(async (): Promise<UpdateInfo | null> => {
    // A preload older than the updates API has nothing to ask.
    if (!window.api?.updates?.check) return null
    lastCheck.current = Date.now()
    setChecking(true)
    try {
      const res = await window.api.updates.check()
      setInfo(res)
      if (res.current) setVersion(res.current)
      if (!res.store && res.hasUpdate && res.latest && localStorage.getItem(SEEN_KEY) !== res.latest) {
        localStorage.setItem(SEEN_KEY, res.latest)
        announce.current()
      }
      return res
    } catch {
      return null // offline or rate-limited: the running version stays on show
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    // The version is known without the network; the search for a newer one runs
    // in the background, now and then, and when the window is used again.
    window.api?.updates
      ?.version()
      .then(setVersion)
      .catch(() => undefined)
    void check()
    const id = setInterval(() => void check(), RECHECK_MS)
    const onFocus = (): void => {
      if (Date.now() - lastCheck.current > FOCUS_RECHECK_MS) void check()
    }
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(id)
      window.removeEventListener('focus', onFocus)
    }
  }, [check])

  const checkNow = (): void => {
    void check().then((res) => {
      if (res && !res.store && !res.hasUpdate) toast.success(t('update.upToDate', { version: res.current }))
    })
  }

  return { version, info, checking, checkNow }
}
