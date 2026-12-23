import type { DocumentRecord } from '@shared/types'
import { ext, fileCategory, type DocCategory } from './docCategory'
import { norm } from './nameMatch'

export interface DocumentFilter {
  type: '' | DocCategory
  attached: '' | 'yes' | 'no'
}

export const NO_DOCUMENT_FILTER: DocumentFilter = { type: '', attached: '' }

export const DOCUMENT_SORTS = ['newest', 'oldest', 'date', 'title'] as const
export type DocumentSort = (typeof DOCUMENT_SORTS)[number]

/** The documents the filter lets through and the search finds. `wordsOf` says what
 *  else about a document can be searched for: the people on it, its kind. */
export function filterDocuments(
  documents: readonly DocumentRecord[],
  filter: DocumentFilter,
  query: string,
  wordsOf: (document: DocumentRecord) => string
): DocumentRecord[] {
  const wanted = norm(query)
  return documents.filter((d) => {
    if (filter.type && fileCategory(d) !== filter.type) return false
    if (filter.attached && (filter.attached === 'yes') !== d.personIds.length > 0) return false
    if (!wanted) return true
    const file = d.filePath.split(/[\\/]/).pop() ?? ''
    return norm([d.title, d.description, file, wordsOf(d)].join(' ')).includes(wanted)
  })
}

export function sortDocuments(documents: readonly DocumentRecord[], sort: DocumentSort, lang: string): DocumentRecord[] {
  const newest = (a: DocumentRecord, b: DocumentRecord): number => b.createdAt.localeCompare(a.createdAt)
  // Without a date, or without a title, at the end.
  const missing = (a: unknown, b: unknown): number => Number(!a) - Number(!b)
  const order: Record<DocumentSort, (a: DocumentRecord, b: DocumentRecord) => number> = {
    newest,
    oldest: (a, b) => newest(b, a),
    date: (a, b) => missing(a.date, b.date) || (b.date ?? '').localeCompare(a.date ?? '') || newest(a, b),
    title: (a, b) => missing(a.title, b.title) || a.title.localeCompare(b.title, lang) || newest(a, b)
  }
  return [...documents].sort(order[sort])
}

/** "PDF", "DOCX", …: what to write on a file without a picture. */
export const fileBadge = (d: DocumentRecord): string =>
  ext(d.filePath).toUpperCase() || (d.mimeType?.split('/')[1] ?? '').toUpperCase()
