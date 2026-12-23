import { describe, it, expect } from 'vitest'
import { buildInvestigationPlan } from '@/lib/boardWizard'
import { formatDisplayDate } from '@shared/dates'
import type { CitationDetail, DocumentRecord, Family, Person, ResearchLog } from '@shared/types'

// Include interpolation values: tests catch guidance aimed at the wrong event.
const t = (key: string, values?: Record<string, unknown>): string => key + (values ? ` ${JSON.stringify(values)}` : '')
const mk = (p: Partial<Person> & { id: string }): Person => ({
  gedcomId: null, fsId: null, givenName: p.id, surname: '', sex: 'U',
  birthDate: null, birthPlace: null, deathDate: null, deathPlace: null,
  deceased: false, illegitimate: false, verified: false,
  callName: null, namePrefix: null, nameSuffix: null, stillborn: false, isPrivate: false,
  burialDate: null, burialPlace: null, christeningDate: null, christeningPlace: null,
  religion: null, birthNote: null, deathNote: null, christeningNote: null, burialNote: null,
  occupation: null, notes: null, profilePhotoId: null, profilePhotoCrop: null, createdAt: '', updatedAt: '', ...p
})
const fam = (f: Partial<Family> & { id: string }): Family => ({
  gedcomId: null, husbandId: null, wifeId: null, marriageDate: null, marriagePlace: null,
  marriageOrder: null, relationship: null, notes: null, childIds: [], ...f
})
const doc = (d: Partial<DocumentRecord> & { id: string }): DocumentRecord => ({
  title: 'Document', kind: 'other', filePath: '/files/record.pdf', mimeType: 'application/pdf',
  date: null, description: null, createdAt: '', personIds: ['X'], ...d
})
const log = (l: Partial<ResearchLog> & { id: string }): ResearchLog => ({
  personId: 'X', date: '2020-01-01', title: 'Research', repository: null, sourceDesc: null,
  dateRange: null, result: 'inconclusive', detail: null, createdAt: '', ...l
})
const citation = (c: Partial<CitationDetail> & { id: string }): CitationDetail => ({
  sourceId: 'source', ownerType: 'person', ownerId: 'X', eventTag: null, page: null, quality: null,
  note: null, sourceTitle: 'Register', sourceAuthor: null, sourcePublication: null,
  sourceText: null, repositoryName: null, recordDate: null, ...c
})
type Options = Parameters<typeof buildInvestigationPlan>[0]
const anchor = mk({ id: 'X' })
const plan = (changes: Partial<Options> = {}) => buildInvestigationPlan({
  relation: 'father', focus: 'birth', anchor, families: [], peopleById: new Map([['X', anchor]]),
  documents: [], logs: [], t, formatDate: date => formatDisplayDate(date, 'iso', 'hu'), ...changes
})
const byId = (...people: Person[]) => new Map(people.map(person => [person.id, person]))
const people = (result: ReturnType<typeof plan>) => result.clues.filter(clue => clue.category === 'people')
const actions = (result: ReturnType<typeof plan>) => result.clues.filter(clue => clue.category === 'actions')

describe('buildInvestigationPlan', () => {
  it('distinguishes a missing father from an already recorded father', () => {
    const mother = mk({ id: 'M' }), father = mk({ id: 'F' }), sibling = mk({ id: 'S' })
    const context = { peopleById: byId(anchor, mother, father, sibling) }
    const missing = plan({ ...context, families: [fam({ id: 'parents', wifeId: 'M', childIds: ['X', 'S'] })] })
    expect(missing.questionKind).toBe('mystery')
    expect(people(missing).map(clue => clue.refId)).toEqual(['M', 'S'])
    const known = plan({ ...context, families: [fam({ id: 'parents', husbandId: 'F', wifeId: 'M', childIds: ['X', 'S'] })] })
    expect(known.questionKind).toBe('note')
    expect(known.mysteryLabel).toContain('question.knownFather')
    expect(known.mysteryContent).toContain('questionContent.verify')
    expect(people(known).map(clue => clue.refId)).toEqual(['F', 'M', 'S'])
    expect(actions(known).map(clue => clue.id)).toContain('action:checkRelationship')
  })

  it('uses an event question for self research, without inventing an unknown relative', () => {
    const result = plan({ relation: 'self', focus: 'death' })
    expect(result.questionKind).toBe('note')
    expect(result.mysteryLabel).toContain('question.self')
    expect(result.mysteryLabel).toContain('event.death')
    expect(result.anchorEdgeLabel).toContain('edge.anchor')
    expect(result.columnTitles.actions).toContain('column.actions')
  })

  it('preserves multiple parent families and relationship types until explicitly scoped', () => {
    const father = mk({ id: 'F' }), adoptive = mk({ id: 'A' }), mother = mk({ id: 'M' })
    const biological = fam({ id: 'bio', husbandId: 'F', wifeId: 'M', childIds: ['X'] })
    const adoption = fam({ id: 'adopt', husbandId: 'A', wifeId: 'M', childIds: ['X'], childRelations: { X: { father: 'adopted', mother: null } } })
    const opts = { peopleById: byId(anchor, father, adoptive, mother), families: [biological, adoption] }
    const unscoped = plan(opts)
    expect(unscoped.alerts.map(item => item.id)).toEqual(expect.arrayContaining(['multipleParents', 'multipleTargets', 'nonBirth']))
    expect(people(unscoped).filter(clue => clue.refId === 'M')).toHaveLength(1)
    expect(people(unscoped).find(clue => clue.refId === 'A')?.edgeLabel).toContain('type.adopted')
    const scoped = plan({ ...opts, familyId: 'bio' })
    expect(scoped.familyId).toBe('bio')
    expect(people(scoped).map(clue => clue.refId)).toEqual(['F', 'M'])
    expect(scoped.alerts).toEqual([])
    expect(plan({ ...opts, families: [...opts.families].reverse() })).toEqual(unscoped)
  })

  it('scopes unions, children and marriage facts to the selected family', () => {
    const spouse1 = mk({ id: 'S1' }), spouse2 = mk({ id: 'S2' }), child1 = mk({ id: 'C1' }), child2 = mk({ id: 'C2' })
    const result = plan({ relation: 'child', focus: 'marriage', familyId: 'u2',
      peopleById: byId(anchor, spouse1, spouse2, child1, child2), families: [
        fam({ id: 'u1', husbandId: 'X', wifeId: 'S1', childIds: ['C1'], marriageDate: '1900', marriagePlace: 'First place' }),
        fam({ id: 'u2', husbandId: 'X', wifeId: 'S2', childIds: ['C2'], marriageDate: '1910', marriagePlace: 'Second place' })
      ] })
    expect(people(result).map(clue => clue.refId)).toEqual(['C2', 'S2'])
    expect(result.questionKind).toBe('note')
    const review = actions(result).find(clue => clue.id === 'action:reviewRecord')!
    expect(review.content).toContain('1910')
    expect(review.content).toContain('Second place')
    expect(JSON.stringify(result)).not.toContain('First place')
  })

  it('warns about a stale family selection and unavailable person references', () => {
    const result = plan({ familyId: 'unrelated', families: [fam({ id: 'parents', husbandId: 'gone', childIds: ['X'] })] })
    expect(result.alerts.map(item => item.id)).toEqual(expect.arrayContaining(['invalidFamily', 'dangling']))
    expect(result.familyId).toBeUndefined()
    expect(result.questionKind).toBe('mystery')
    expect(people(result)).toHaveLength(0)
  })

  it('never substitutes birth details for a missing death or marriage event', () => {
    const born = mk({ id: 'X', birthDate: '1801-04-03', birthPlace: 'Birthtown' })
    for (const focus of ['marriage', 'death'] as const) {
      const result = plan({ relation: 'self', focus, anchor: born, peopleById: byId(born) })
      const taskText = JSON.stringify(actions(result))
      expect(taskText).not.toContain('1801')
      expect(taskText).not.toContain('Birthtown')
      expect(actions(result).map(clue => clue.id)).toEqual(expect.arrayContaining(['action:findDate', 'action:findPlace']))
    }
  })

  it('retains baptism and burial as separate facts, without treating them as birth/death dates', () => {
    const person = mk({ id: 'X', christeningDate: '1880-06-02', christeningPlace: 'Chapel', christeningNote: 'Godparent note', burialDate: '1941-08-03', burialPlace: 'Cemetery' })
    const result = plan({ relation: 'self', focus: 'birth', anchor: person, peopleById: byId(person) })
    const facts = result.clues.find(clue => clue.id === 'facts:X')!
    expect(facts.content).toContain('fact.christened')
    expect(facts.content).toContain('Godparent note')
    expect(facts.content).toContain('fact.buried')
    expect(actions(result).map(clue => clue.id)).toContain('action:findDate')
    expect(actions(result).find(clue => clue.id === 'action:findDate')?.label).toContain('event.birth')
    expect(actions(result).find(clue => clue.id === 'action:findDate')?.label).not.toContain('focus.birth')
  })

  it.each(['partner', 'none', 'other'] as const)('does not assume marriage for relationship=%s', relationship => {
    const spouse = mk({ id: 'S' })
    const result = plan({ relation: 'spouse', focus: 'marriage', peopleById: byId(anchor, spouse),
      families: [fam({ id: 'union', husbandId: 'X', wifeId: 'S', relationship })] })
    expect(result.alerts.some(item => item.id === 'nonMarriage')).toBe(true)
    expect(result.questionKind).toBe('note')
    const ids = actions(result).map(clue => clue.id)
    expect(ids).toContain('action:checkUnion')
    expect(ids).not.toContain('action:checkRelationship')
    expect(actions(result).find(clue => clue.id === 'action:checkUnion')?.reason).toContain('checkUnionReason')
    expect(ids).not.toContain('action:findDate')
    expect(ids).not.toContain('action:findPlace')
    expect(ids).not.toContain('action:searchRecord')
    expect(ids.length).toBeGreaterThanOrEqual(3)
  })

  it('asks for missing details in another union even if one marriage is complete', () => {
    const first = mk({ id: 'S1', givenName: 'First partner' }), second = mk({ id: 'S2', givenName: 'Second partner' })
    const result = plan({ relation: 'self', focus: 'marriage', families: [
      fam({ id: 'u1', husbandId: 'X', wifeId: 'S1', marriageDate: '1900', marriagePlace: 'Town' }),
      fam({ id: 'u2', husbandId: 'X', wifeId: 'S2' })
    ], peopleById: byId(anchor, first, second) })
    expect(actions(result).map(clue => clue.id)).toEqual(expect.arrayContaining(['action:findDate', 'action:findPlace', 'action:reviewRecord']))
    for (const id of ['action:findDate', 'action:findPlace', 'action:reviewRecord']) {
      const task = actions(result).find(clue => clue.id === id)!
      expect(task.reason).toContain('eventSubject')
      expect(task.content).toContain('First partner')
      expect(task.content).toContain('Second partner')
      expect(task.content).toContain('1900')
      expect(task.content).toContain('Town')
    }
  })

  it.each(['father', 'mother', 'child', 'spouse', 'self'] as const)('names the anchor as event subject for relation=%s', relation => {
    const subject = mk({ id: 'X', givenName: 'Investigated subject', birthDate: '1801', birthPlace: 'Subject town' })
    const relative = mk({ id: 'R', givenName: 'Recorded relative', birthDate: '1859', birthPlace: 'Relative town' })
    const result = plan({ relation, focus: 'birth', anchor: subject, peopleById: byId(subject, relative), families: [
      fam({ id: 'parents', husbandId: 'R', wifeId: 'R', childIds: ['X'] }),
      fam({ id: 'union', husbandId: 'X', wifeId: 'R', childIds: ['R'] })
    ] })
    const task = actions(result).find(clue => clue.id === 'action:reviewRecord')!
    expect(task.reason).toContain('Investigated subject')
    expect(task.reason).toContain('event.birth')
    expect(task.content).toContain('1801')
    expect(task.content).toContain('Subject town')
    expect(task.content).not.toContain('1859')
    expect(task.content).not.toContain('Relative town')
  })

  it('names the selected person in every missing-event action', () => {
    const subject = mk({ id: 'X', givenName: 'Specific subject' })
    const result = plan({ relation: 'child', focus: 'death', anchor: subject, peopleById: byId(subject) })
    for (const id of ['action:findDate', 'action:findPlace', 'action:searchRecord']) {
      const task = actions(result).find(clue => clue.id === id)!
      expect(task.reason).toContain('Specific subject')
      expect(task.reason).toContain('event.death')
      expect(task.content).toContain('context.unknown')
    }
  })

  it('reserves the final task for documenting findings even with many urgent checks', () => {
    const subject = mk({ id: 'X', birthDate: '1900', deathDate: '1800' }), father = mk({ id: 'F' })
    const result = plan({ relation: 'father', focus: 'marriage', anchor: subject, peopleById: byId(subject, father),
      families: [fam({ id: 'parents', husbandId: 'F', childIds: ['X'] }),
        fam({ id: 'u1', husbandId: 'X', marriageDate: '1920', marriagePlace: 'Town' }),
        fam({ id: 'u2', husbandId: 'X' })], documents: [doc({ id: 'd' })], logs: [log({ id: 'l' })] })
    const tasks = actions(result)
    expect(tasks).toHaveLength(6)
    expect(tasks.slice(0, 5).every(clue => clue.priority === 'high')).toBe(true)
    expect(tasks[5].id).toBe('action:recordFindings')
  })

  it('deduplicates and ranks relevant documents, limits transparently and preselects only three', () => {
    const photo = doc({ id: 'photo', title: 'Portrait', mimeType: 'image/jpeg', filePath: '/a/P.JPG', kind: 'photo' })
    const certificate = doc({ id: 'z-birth', title: 'Birth record', kind: 'certificate' })
    const docs = [photo, certificate, photo, doc({ id: 'irrelevant', personIds: ['OTHER'] }),
      ...Array.from({ length: 14 }, (_, i) => doc({ id: `record-${i}` }))]
    const result = plan({ documents: docs })
    const selected = result.clues.filter(clue => clue.id.startsWith('document:'))
    expect(selected).toHaveLength(12)
    expect(selected[0].refId).toBe('z-birth')
    expect(selected.filter(clue => clue.defaultSelected)).toHaveLength(3)
    expect(selected.some(clue => clue.refId === 'irrelevant')).toBe(false)
    expect(result.alerts.find(item => item.id === 'sourceLimit')?.text).toContain('16')
    expect(plan({ documents: [...docs].reverse() })).toEqual(result)
    const image = plan({ documents: [photo] }).clues.find(clue => clue.refId === 'photo')!
    expect(image.kind).toBe('evidence')
    expect(image.ext).toBe('jpg')
  })

  it('retains relevant person/family citations with provenance and prioritizes event tags', () => {
    const result = plan({ relation: 'self', focus: 'marriage', familyId: 'union',
      families: [fam({ id: 'union', husbandId: 'X' })], citations: [
        citation({ id: 'a-unrelated', ownerId: 'OTHER' }),
        citation({ id: 'other-family', ownerType: 'family', ownerId: 'OTHER' }),
        citation({ id: 'birth', eventTag: 'BIRT' }),
        citation({ id: 'marriage', ownerType: 'family', ownerId: 'union', eventTag: 'MARR', page: '42',
          sourceTitle: 'Marriage register', repositoryName: 'Archive', sourceText: 'Original transcription', quality: '2' })
      ] })
    const sources = result.clues.filter(clue => clue.id.startsWith('citation:'))
    expect(sources.map(clue => clue.id)).toEqual(['citation:marriage', 'citation:birth'])
    expect(sources[0].content).toContain('42')
    expect(sources[0].content).toContain('Archive')
    expect(sources[0].content).toContain('Original transcription')
    expect(sources[0].edgeCertainty).toBe('theory')
  })

  it('preserves negative research scope/details without suppressing a search task', () => {
    const negative = log({ id: 'negative', date: '2026-02-01', result: 'negative', repository: 'Parish archive',
      sourceDesc: 'Register volume 2', dateRange: '1870–1880', detail: 'Pages 1–40 searched; page 12 missing.' })
    const result = plan({ logs: [negative, negative, log({ id: 'old', date: '2020-01-01' }), log({ id: 'third', date: '2019-01-01' })] })
    const notes = result.clues.filter(clue => clue.category === 'research')
    expect(notes).toHaveLength(3)
    expect(notes[0].id).toBe('research:negative')
    expect(notes[0].content).toContain('Register volume 2')
    expect(notes[0].content).toContain('1870–1880')
    expect(notes[0].content).toContain('page 12 missing')
    expect(notes.filter(clue => clue.defaultSelected)).toHaveLength(2)
    expect(actions(result).map(clue => clue.id)).toContain('action:searchRecord')
    expect(actions(result).map(clue => clue.id)).toContain('action:reviewResearch')
  })

  it.each([
    ['1900', '1890', true], ['BET 1900 AND 1910', 'BEF 1890', true],
    ['ABT 1900', '1890', false], ['BEF 1900', '1890', false],
    ['BET 1880 AND 1900', '1890', false], ['1900-12-01', '1900-01-01', false]
  ])('flags only certain year-order conflicts (%s / %s)', (birthDate, deathDate, conflict) => {
    const result = plan({ anchor: mk({ id: 'X', birthDate, deathDate }) })
    expect(result.alerts.some(item => item.id === 'dateOrder')).toBe(conflict)
    if (conflict) expect(actions(result)[0].id).toBe('action:checkConflict')
  })

  it('keeps three to six explained, prioritized tasks and unique stable clue IDs', () => {
    const emptyNonMarriage = plan({ relation: 'self', focus: 'marriage', families: [fam({ id: 'u', husbandId: 'X', relationship: 'none' })] })
    const complete = mk({ id: 'X', birthDate: '1900', birthPlace: 'Town' })
    const scenarios = [plan(), emptyNonMarriage, plan({ relation: 'self', anchor: complete }), plan({ anchor: mk({ id: 'X', birthDate: '1900', deathDate: '1800' }) })]
    for (const result of scenarios) {
      const tasks = actions(result)
      expect(tasks.length).toBeGreaterThanOrEqual(3)
      expect(tasks.length).toBeLessThanOrEqual(6)
      expect(tasks[tasks.length - 1].id).toBe('action:recordFindings')
      expect(tasks.every(clue => clue.reason && clue.defaultSelected && clue.priority)).toBe(true)
      const firstNormal = tasks.findIndex(clue => clue.priority === 'normal')
      if (firstNormal >= 0) expect(tasks.slice(firstNormal).every(clue => clue.priority === 'normal')).toBe(true)
      expect(new Set(result.clues.map(clue => clue.id)).size).toBe(result.clues.length)
      expect(result.clues.filter(clue => clue.category === 'people' || clue.category === 'facts').every(clue => clue.defaultSelected)).toBe(true)
    }
  })

  it('sees no contradiction in a date that is only about right, in whichever language it says so', () => {
    const alerts = (birthDate: string, deathDate: string): string[] => {
      const person = mk({ id: 'X', birthDate, deathDate })
      return plan({ anchor: person, peopleById: byId(person) }).alerts.map(item => item.id)
    }
    expect(alerts('1850', '1849')).toContain('dateOrder')
    for (const about of ['ABT 1850', 'about 1850', '1850 körül']) expect(alerts(about, '1849')).not.toContain('dateOrder')
    expect(alerts('after 1850', '1849')).toContain('dateOrder')
  })

  it('writes every date on the cards the way the user reads dates', () => {
    const person = mk({ id: 'X', birthDate: 'ABT 1850', christeningDate: '1850-03-07' })
    const cards = plan({
      relation: 'self', focus: 'marriage', anchor: person, peopleById: byId(person),
      families: [fam({ id: 'f', husbandId: 'X', marriageDate: 'before 1875' })],
      documents: [doc({ id: 'd', date: 'BET 1860 AND 1870' })],
      citations: [citation({ id: 'c', recordDate: '7 MAR 1851' })],
      logs: [log({ id: 'l', date: '2026-12-23' })],
      formatDate: date => formatDisplayDate(date, 'eu', 'hu')
    }).clues.map(clue => clue.content).join('\n')
    for (const shown of ['kb. 1850', '07.03.1850', '1875 előtt', '1860 és 1870 között', '07.03.1851', '23.12.2026'])
      expect(cards).toContain(shown)
    expect(cards).not.toMatch(/ABT|BET|before|MAR|\d-\d\d/)
  })
})
