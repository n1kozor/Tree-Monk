import type { CitationDetail } from '@shared/types'

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"' }

/** A source as FamilySearch words it carries markup (`<i>FamilySearch</i>`). */
export const plainText = (text: string | null | undefined): string =>
  (text ?? '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(amp|lt|gt|quot);/g, (_, name: string) => ENTITIES[name])

/** All that is known about it, to be pasted somewhere. */
export const citationText = (c: CitationDetail): string =>
  [c.sourceTitle, c.sourceAuthor, c.sourcePublication, c.page, c.repositoryName].filter(Boolean).map(plainText).join('\n')
