import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/store/useAppStore'

/** Everyone with a source or a document behind them. */
export function useSourcedPeople(): ReadonlySet<string> {
  const documents = useAppStore((s) => s.documents)
  const nonce = useAppStore((s) => s.sourcesNonce)
  const [cited, setCited] = useState<readonly string[]>([])

  useEffect(() => {
    let stale = false
    window.api.research
      .citedPeople()
      .then((ids) => !stale && setCited(ids))
      .catch(() => undefined)
    return () => {
      stale = true
    }
  }, [nonce, documents])

  return useMemo(() => {
    const ids = new Set(cited)
    for (const d of documents) for (const id of d.personIds) ids.add(id)
    return ids
  }, [cited, documents])
}
