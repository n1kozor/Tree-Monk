import { useMemo } from 'react'
import type { CitationDetail, DocumentRecord } from '@shared/types'
import { usePersonData } from '@/hooks/usePersonData'
import { useAppStore } from '@/store/useAppStore'

/** What there is to prove what is said about somebody. */
export interface PersonSourceData {
  documents: DocumentRecord[]
  /** Which fact (BIRT, DEAT…) a document is about, by its id. */
  tags: ReadonlyMap<string, string | null>
  citations: CitationDetail[]
}

const NOTHING = { tags: new Map<string, string | null>(), citations: [] as CitationDetail[] }

export function usePersonSources(personId: string): PersonSourceData {
  const all = useAppStore((s) => s.documents)
  const documents = useMemo(() => all.filter((d) => d.personIds.includes(personId)), [all, personId])
  const { tags, citations } = usePersonData(
    async () => {
      const [rows, citations] = await Promise.all([
        window.api.documents.tagsForPerson(personId),
        window.api.research.citationsForPerson(personId)
      ])
      return { tags: new Map(rows.map((r) => [r.documentId, r.eventTag])), citations }
    },
    NOTHING,
    personId
  )
  return useMemo(() => ({ documents, tags, citations }), [documents, tags, citations])
}

/** Tells everybody who shows sources that they are not the same any more. */
export async function sourcesChanged(): Promise<void> {
  const { refreshDocuments, bumpSources } = useAppStore.getState()
  await refreshDocuments()
  bumpSources()
}
