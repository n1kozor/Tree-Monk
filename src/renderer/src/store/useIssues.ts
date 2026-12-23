import { create } from 'zustand'
import type { DuplicateCandidate, SanityIssue, ValueKind } from '@shared/types'

interface IssuesState {
  /** Contradictions in the tree. Everything here is null until the first scan is over. */
  issues: SanityIssue[] | null
  /** Pairs that may be one person, entered twice. */
  duplicates: DuplicateCandidate[] | null
  /** How many groups of spellings wait to be unified, by kind of value. */
  spellings: Record<ValueKind, number> | null
  scanning: boolean
  scan: (language: string) => Promise<void>
  countSpellings: (language: string) => Promise<void>
  /** Hidden by the user, or just put right. */
  dropIssue: (issue: SanityIssue) => void
  dropDuplicate: (pair: DuplicateCandidate) => void
}

/**
 * What is wrong with the open tree. One scan serves everybody who shows some of it:
 * the Issues page, the number in the sidebar, the marks on the tree and the notes on
 * a person's page. <App> keeps it up to date (useIssueScans).
 */
export const useIssues = create<IssuesState>((set) => ({
  issues: null,
  duplicates: null,
  spellings: null,
  scanning: false,

  scan: async (language) => {
    const { sanity, duplicates, values } = window.api
    set({ scanning: true })
    const [issues, pairs, spellings] = await Promise.allSettled([
      sanity.check(),
      duplicates.scan(),
      values.summary(language)
    ])
    set({
      scanning: false,
      // What could not be scanned stays as it was.
      ...(issues.status === 'fulfilled' && { issues: issues.value }),
      ...(pairs.status === 'fulfilled' && { duplicates: pairs.value }),
      ...(spellings.status === 'fulfilled' && { spellings: spellings.value })
    })
  },

  countSpellings: async (language) => set({ spellings: await window.api.values.summary(language) }),

  dropIssue: (issue) => set((s) => ({ issues: s.issues?.filter((i) => i.key !== issue.key) ?? null })),
  dropDuplicate: (pair) => set((s) => ({ duplicates: s.duplicates?.filter((p) => p !== pair) ?? null }))
}))

export const total = (spellings: Record<ValueKind, number> | null): number =>
  Object.values(spellings ?? {}).reduce((a, b) => a + b, 0)

/** How many entries the Issues page has. */
export const useIssueCount = (): number =>
  useIssues((s) => (s.issues?.length ?? 0) + (s.duplicates?.length ?? 0) + total(s.spellings))
