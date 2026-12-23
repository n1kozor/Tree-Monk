import { useEffect, useState } from 'react'
import { useAppStore } from '@/store/useAppStore'

/**
 * What is kept about a person besides their record: events, witnesses, sources…
 * It is read again whenever any of it changes, so that a profile and the side panel
 * over it never tell two different things. Whoever changes something says so with
 * `bumpPersonSync` (of a source: `bumpSources`).
 *
 * @param of Whose it is; another one is read at once.
 */
export function usePersonData<T>(load: () => Promise<T>, nothing: T, ...of: string[]): T {
  const version = useAppStore((s) => s.personSyncNonce + s.sourcesNonce)
  const [data, setData] = useState(nothing)
  useEffect(() => {
    let wanted = true
    void load().then(
      (found) => wanted && setData(found),
      () => wanted && setData(nothing)
    )
    return () => {
      wanted = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, ...of])
  return data
}
