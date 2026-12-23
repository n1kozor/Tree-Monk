import { describe, expect, it } from 'vitest'
import type { DocumentRecord } from '@shared/types'
import { filterDocuments, NO_DOCUMENT_FILTER, sortDocuments } from '@/lib/documentFilter'

const doc = (id: string, d: Partial<DocumentRecord> = {}): DocumentRecord =>
  ({
    id,
    title: '',
    description: null,
    kind: 'other',
    filePath: `${id}.jpg`,
    mimeType: null,
    date: null,
    personIds: [],
    createdAt: '2026-01-01',
    ...d
  }) as DocumentRecord

const ids = (docs: readonly DocumentRecord[]): string[] => docs.map((d) => d.id)
const nobody = (): string => ''

describe('filterDocuments', () => {
  it('narrows by the type of the file and by being attached', () => {
    const docs = [doc('photo', { personIds: ['p'] }), doc('scan', { filePath: 'C:\\x\\scan.pdf' }), doc('loose')]
    expect(ids(filterDocuments(docs, { ...NO_DOCUMENT_FILTER, type: 'pdf' }, '', nobody))).toEqual(['scan'])
    expect(ids(filterDocuments(docs, { ...NO_DOCUMENT_FILTER, attached: 'yes' }, '', nobody))).toEqual(['photo'])
    expect(ids(filterDocuments(docs, { ...NO_DOCUMENT_FILTER, attached: 'no' }, '', nobody))).toEqual(['scan', 'loose'])
  })

  it('finds the title, the file and the people without their accents', () => {
    const docs = [doc('a', { title: 'Esküvő' }), doc('b', { filePath: 'C:\\kepek\\eskuvo-1930.jpg' }), doc('c'), doc('d')]
    const people = (d: DocumentRecord): string => (d.id === 'c' ? 'Esküvős Ágnes' : '')
    expect(ids(filterDocuments(docs, NO_DOCUMENT_FILTER, 'ESKUVO', people))).toEqual(['a', 'b', 'c'])
  })

  it('does not search the folder', () => {
    expect(filterDocuments([doc('a', { filePath: 'C:\\kepek\\x.jpg' })], NO_DOCUMENT_FILTER, 'kepek', nobody)).toEqual([])
  })
})

describe('sortDocuments', () => {
  it('has those without a date or a title at the end', () => {
    const docs = [
      doc('none', { createdAt: '2026-03-01' }),
      doc('old', { date: '1890-01-01', title: 'Zárda' }),
      doc('new', { date: '1950-01-01', title: 'Ádám' })
    ]
    expect(ids(sortDocuments(docs, 'date', 'hu'))).toEqual(['new', 'old', 'none'])
    expect(ids(sortDocuments(docs, 'title', 'hu'))).toEqual(['new', 'old', 'none'])
    expect(ids(sortDocuments(docs, 'newest', 'hu'))[0]).toBe('none')
  })
})
