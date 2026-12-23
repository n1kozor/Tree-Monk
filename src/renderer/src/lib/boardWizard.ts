import type { CitationDetail, DocumentRecord, EdgeCertainty, Family, Person, ResearchLog } from '@shared/types'
import { readDate } from '@shared/dates'
import { fullName, lifeYears, yearOf } from './utils'

export type WizardRelation = 'father' | 'mother' | 'child' | 'spouse' | 'self'
export type WizardFocus = 'birth' | 'marriage' | 'death'
export type InvestigationCategory = 'people' | 'facts' | 'sources' | 'research' | 'actions'

export interface InvestigationClue {
  /** Stable within an investigation, independently of locale and input order. */
  id: string
  category: InvestigationCategory
  kind: 'person' | 'note' | 'evidence' | 'document'
  label: string
  content?: string | null
  refId?: string | null
  mime?: string
  ext?: string
  priority?: 'high' | 'normal'
  reason?: string
  edgeCertainty?: EdgeCertainty
  edgeLabel?: string
  defaultSelected?: boolean
}

export interface InvestigationPlan {
  zoneTitle: string
  mysteryLabel: string
  mysteryContent: string | null
  questionKind: 'mystery' | 'note'
  alerts: Array<{ id: string; severity: 'info' | 'warning'; text: string }>
  familyId?: string
  anchor: { id: string; label: string }
  anchorEdgeLabel: string
  columnTitles: { people: string; sources: string; actions: string }
  clues: InvestigationClue[]
}

type T = (k: string, o?: Record<string, unknown>) => string
const extOf = (path: string): string => path.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ''
const order = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0
const present = (value: string | null | undefined): string => value?.trim() ?? ''

/** Stable ID deduplication: incoming database order does not affect the plan. */
function unique<T extends { id: string }>(items: T[]): T[] {
  return [...new Map(items.map(item => [item.id, item])).values()].sort((a, b) => order(a.id, b.id))
}

const personSub = (p: Person): string => [lifeYears(p), present(p.birthPlace)].filter(Boolean).join(' · ')

/** Conservative year bounds: approximate dates cannot establish a conflict. */
function yearBounds(date: string | null): [number, number] | null {
  const { qual, core, end } = readDate(date)
  const year = Number(yearOf(core))
  if (!year || qual === 'ABT') return null
  if (qual === 'BEF') return [-Infinity, year]
  if (qual === 'AFT') return [year, Infinity]
  if (qual === 'BET') {
    const last = Number(yearOf(end))
    return last >= year ? [year, last] : null
  }
  return [year, year]
}

/** Pure, local rules. Suggestions describe recorded data; they never invent evidence. */
export function buildInvestigationPlan(opts: {
  relation: WizardRelation
  focus: WizardFocus
  anchor: Person
  families: Family[]
  peopleById: Map<string, Person>
  documents: DocumentRecord[]
  logs: ResearchLog[]
  citations?: CitationDetail[]
  familyId?: string
  t: T
  /** A stored date as the user reads it. */
  formatDate: (date: string | null | undefined) => string
}): InvestigationPlan {
  const { relation, focus, anchor, peopleById, t, formatDate } = opts
  const v = (key: string, values?: Record<string, unknown>): string => t(`board.wizard.v2.${key}`, values)
  const name = fullName(anchor)
  const event = v(`event.${focus}`)
  const unknown = v('context.unknown')
  const clues = new Map<string, InvestigationClue>()
  const alerts: InvestigationPlan['alerts'] = []
  const alert = (id: string, severity: 'info' | 'warning', values?: Record<string, unknown>): void => {
    if (!alerts.some(item => item.id === id)) alerts.push({ id, severity, text: v(`alert.${id}`, values) })
  }
  const add = (clue: InvestigationClue): void => {
    if (!clues.has(clue.id)) clues.set(clue.id, {
      defaultSelected: true, edgeCertainty: 'theory', edgeLabel: v('edge.context'), ...clue
    })
  }
  const parentHunt = relation === 'father' || relation === 'mother'
  const families = unique(opts.families)
  const allParents = families.filter(f => f.childIds.includes(anchor.id))
  const allUnions = families.filter(f => f.husbandId === anchor.id || f.wifeId === anchor.id)
  const eligible = parentHunt ? allParents : allUnions
  const selected = opts.familyId ? eligible.find(f => f.id === opts.familyId) : undefined
  if (opts.familyId && !selected) alert('invalidFamily', 'warning')
  const parents = parentHunt && selected ? [selected] : allParents
  const unions = !parentHunt && selected ? [selected] : allUnions
  if (parentHunt && parents.length > 1) alert('multipleParents', 'info', { count: parents.length })
  const relevantFamilies = parentHunt ? unique([...parents, ...unions]) : unions
  const familyIds = new Set(relevantFamilies.map(f => f.id))
  const peopleRoles = new Map<string, Set<string>>()
  const addPerson = (id: string | null, role: string): void => {
    if (!id || id === anchor.id) return
    if (!peopleById.has(id)) { alert('dangling', 'warning'); return }
    if (!peopleRoles.has(id)) peopleRoles.set(id, new Set())
    peopleRoles.get(id)!.add(role)
  }
  const typedRole = (role: string, type: string | null | undefined): string => type
    ? v('role.typed', { role, type: v(`type.${type}`) }) : role
  const targetIds = new Set<string>()
  const rememberTarget = (id: string | null): void => { if (id && peopleById.has(id)) targetIds.add(id) }
  if (parentHunt) {
    for (const f of parents) {
      const types = f.childRelations?.[anchor.id]
      if (types?.father || types?.mother) alert('nonBirth', 'info')
      addPerson(f.husbandId, typedRole(v('role.father'), types?.father))
      addPerson(f.wifeId, typedRole(v('role.mother'), types?.mother))
      rememberTarget(relation === 'father' ? f.husbandId : f.wifeId)
      for (const id of [...new Set(f.childIds)].sort(order)) {
        if (id !== anchor.id) addPerson(id, v('role.sibling'))
      }
    }
    if (targetIds.size > 1) alert('multipleTargets', 'warning')
  }
  for (const f of unions) {
    const spouseId = f.husbandId === anchor.id ? f.wifeId : f.husbandId
    const spouseRole = f.relationship === 'none' ? v('role.coParent')
      : f.relationship === 'partner' ? v('role.partner')
        : f.relationship === 'other' ? v('role.otherPartner') : t('board.wizard.role.spouse')
    addPerson(spouseId, spouseRole)
    if (relation === 'spouse') rememberTarget(spouseId)
    if (f.relationship) alert('nonMarriage', 'info')
    if (relation === 'child' || relation === 'spouse' || relation === 'self') {
      for (const id of [...new Set(f.childIds)].sort(order)) {
        const type = f.childRelations?.[id]?.[f.husbandId === anchor.id ? 'father' : 'mother']
        addPerson(id, typedRole(t('board.wizard.role.knownChild'), type))
        if (relation === 'child') rememberTarget(id)
      }
    }
  }
  for (const [id, roles] of [...peopleRoles].sort(([a], [b]) => order(a, b))) {
    const person = peopleById.get(id)!
    const role = [...roles].sort(order).join(' · ')
    add({ id: `person:${id}`, category: 'people', kind: 'person', refId: id,
      label: fullName(person), content: [role, personSub(person)].filter(Boolean).join('\n'), edgeLabel: role })
  }

  const vitals: string[] = []
  for (const [key, date, place, note] of [
    ['born', anchor.birthDate, anchor.birthPlace, anchor.birthNote],
    ['died', anchor.deathDate, anchor.deathPlace, anchor.deathNote],
    ['christened', anchor.christeningDate, anchor.christeningPlace, anchor.christeningNote],
    ['buried', anchor.burialDate, anchor.burialPlace, anchor.burialNote]
  ] as const) {
    const values = { date: formatDate(date) || unknown, place: present(place) || unknown }
    if (present(date) || present(place)) vitals.push(key === 'born' || key === 'died'
      ? t(`board.wizard.fact.${key}`, values) : v(`fact.${key}`, values))
    if (present(note)) vitals.push(present(note))
  }
  if (present(anchor.religion)) vitals.push(v('fact.religion', { value: anchor.religion }))
  if (present(anchor.occupation)) vitals.push(v('fact.occupation', { value: anchor.occupation }))
  if (vitals.length) add({ id: `facts:${anchor.id}`, category: 'facts', kind: 'note',
    label: t('board.wizard.fact.title'), content: vitals.join('\n') })
  for (const f of relevantFamilies) {
    const partners = [f.husbandId, f.wifeId].flatMap(id => id && peopleById.has(id) ? [fullName(peopleById.get(id)!)] : [])
    const content = [v('fact.family', { names: partners.join(' · ') || unknown })]
    if (present(f.marriageDate) || present(f.marriagePlace)) content.push(t('board.wizard.fact.marriage', {
      spouse: partners.join(' · ') || unknown, date: formatDate(f.marriageDate) || unknown, place: present(f.marriagePlace) || unknown
    }))
    if (present(f.notes)) content.push(present(f.notes))
    // Family context remains inspectable even when its marriage is not recorded.
    add({ id: `family:${f.id}`, category: 'facts', kind: 'note',
      label: v('fact.family', { names: partners.join(' · ') || unknown }), content: content.slice(1).join('\n') || content[0] })
  }
  const born = yearBounds(anchor.birthDate), died = yearBounds(anchor.deathDate)
  if (born && died && died[1] < born[0]) alert('dateOrder', 'warning')

  const relatedIds = new Set([anchor.id, ...peopleRoles.keys()])
  const documentRank = (doc: DocumentRecord): number => {
    const tags = focus === 'birth' ? /\b(birth|baptism|christen|szület|kereszt)/i
      : focus === 'marriage' ? /\b(marriage|wedding|házass|esküvő)/i : /\b(death|burial|halál|halotti|temet)/i
    return (tags.test(`${doc.title} ${doc.description ?? ''}`) ? 4 : 0) + (doc.kind === 'certificate' ? 2 : doc.kind === 'census' ? 1 : 0)
  }
  const documents = unique(opts.documents).filter(doc => !doc.personIds.length || doc.personIds.some(id => relatedIds.has(id)))
    .sort((a, b) => documentRank(b) - documentRank(a) || order(a.id, b.id))
  if (documents.length > 12) alert('sourceLimit', 'info', { shown: 12, count: documents.length })
  for (const [index, doc] of documents.slice(0, 12).entries()) {
    add({ id: `document:${doc.id}`, category: 'sources',
      kind: (doc.mimeType ?? '').startsWith('image/') ? 'evidence' : 'document',
      label: doc.title || t('board.wizard.role.document'), refId: doc.id,
      content: [doc.date ? v('field.date', { value: formatDate(doc.date) }) : '', doc.description].filter(Boolean).join('\n'),
      mime: doc.mimeType ?? undefined, ext: extOf(doc.filePath),
      edgeLabel: v('edge.source'), defaultSelected: index < 3 })
  }
  const eventTags: Record<WizardFocus, string[]> = { birth: ['BIRT', 'CHR', 'BAPM'], marriage: ['MARR'], death: ['DEAT', 'BURI'] }
  const citations = unique(opts.citations ?? []).filter(c => c.ownerType === 'person' ? relatedIds.has(c.ownerId) : familyIds.has(c.ownerId))
    .sort((a, b) => Number(eventTags[focus].includes((b.eventTag ?? '').toUpperCase())) - Number(eventTags[focus].includes((a.eventTag ?? '').toUpperCase())) || order(a.id, b.id))
  if (citations.length > 8) alert('citationLimit', 'info', { shown: 8, count: citations.length })
  for (const [index, citation] of citations.slice(0, 8).entries()) {
    const fields = [
      ['date', formatDate(citation.recordDate)], ['event', citation.eventTag], ['source', citation.sourceTitle],
      ['author', citation.sourceAuthor], ['publication', citation.sourcePublication],
      ['repository', citation.repositoryName], ['page', citation.page], ['quality', citation.quality]
    ] as const
    add({ id: `citation:${citation.id}`, category: 'sources', kind: 'note', label: citation.sourceTitle || t('board.wizard.role.document'),
      content: [...fields.flatMap(([key, value]) => present(value) ? [v(`field.${key}`, { value })] : []),
        present(citation.note), present(citation.sourceText)].filter(Boolean).join('\n'),
      edgeLabel: v('edge.source'), defaultSelected: index < 2 })
  }
  const logs = unique(opts.logs).filter(log => log.personId === null || relatedIds.has(log.personId))
    .sort((a, b) => order(b.date, a.date) || order(a.id, b.id))
  if (logs.length > 8) alert('logLimit', 'info', { shown: 8, count: logs.length })
  for (const [index, log] of logs.slice(0, 8).entries()) {
    add({ id: `research:${log.id}`, category: 'research', kind: 'note',
      label: log.title || t('board.wizard.role.priorResearch'),
      content: [formatDate(log.date), t(`research.result.${log.result}`, { defaultValue: log.result }),
        log.repository ? v('field.repository', { value: log.repository }) : '',
        log.sourceDesc ? v('field.source', { value: log.sourceDesc }) : '',
        log.dateRange ? v('field.period', { value: log.dateRange }) : '', present(log.detail)].filter(Boolean).join('\n'),
      defaultSelected: index < 2 })
  }

  // Each focus uses only its own recorded event. Birth is never substituted for
  // a marriage/death year; baptism and burial are visible clues, not equal dates.
  const marriageFamilies = unions.filter(f => !f.relationship || present(f.marriageDate) || present(f.marriagePlace))
  const nonMarriageOnly = focus === 'marriage' && unions.length > 0 && !marriageFamilies.length
  const events: Array<{ date: string; place: string; family?: Family }> = focus === 'marriage'
    ? marriageFamilies.map(f => ({ date: formatDate(f.marriageDate), place: present(f.marriagePlace), family: f }))
    : [{ date: formatDate(focus === 'birth' ? anchor.birthDate : anchor.deathDate),
      place: present(focus === 'birth' ? anchor.birthPlace : anchor.deathPlace) }]
  const hasDate = events.some(item => !!item.date)
  const hasPlace = events.some(item => !!item.place)
  const missingDate = !events.length || events.some(item => !item.date)
  const missingPlace = !events.length || events.some(item => !item.place)
  const eventSubject = v('eventSubject', { name, event })
  const eventContext = events.length ? events.map(item => {
    const partners = item.family ? [item.family.husbandId, item.family.wifeId]
      .flatMap(id => id && peopleById.has(id) ? [fullName(peopleById.get(id)!)] : []) : []
    return [item.family ? v('fact.family', { names: partners.join(' · ') || unknown }) : '',
      v('field.date', { value: item.date || unknown }), v('field.place', { value: item.place || unknown })
    ].filter(Boolean).join('\n')
  }).join('\n\n') : unknown
  const actions: InvestigationClue[] = []
  const action = (key: string, priority: 'high' | 'normal', values?: Record<string, unknown>): void => {
    const isEventAction = ['findDate', 'findPlace', 'searchRecord', 'reviewRecord'].includes(key)
    const reason = [isEventAction ? eventSubject : '', v(`action.${key}Reason`, values)].filter(Boolean).join('\n')
    actions.push({ id: `action:${key}`, category: 'actions', kind: 'note', priority,
      label: v(`action.${key}`, { event }), reason, content: reason + (isEventAction ? `\n\n${eventContext}` : ''),
      edgeCertainty: 'theory', edgeLabel: v('edge.action'), defaultSelected: true })
  }
  if (alerts.some(item => item.severity === 'warning')) action('checkConflict', 'high')
  if (missingDate && !nonMarriageOnly) action('findDate', 'high')
  if (missingPlace && !nonMarriageOnly) action('findPlace', 'high')
  if (hasDate || hasPlace) action('reviewRecord', 'high')
  if (nonMarriageOnly) action('checkUnion', 'high')
  if (parentHunt && (targetIds.size || alerts.some(item => item.id === 'nonBirth'))) action('checkRelationship', 'high')
  if (peopleRoles.size) action('crossCheck', 'normal', { count: peopleRoles.size })
  if (documents.length || citations.length) action('reviewSources', 'normal', { count: documents.length + citations.length })
  else if (!nonMarriageOnly) action('searchRecord', 'normal')
  if (logs.length) action('reviewResearch', 'normal')
  if (actions.length < 2) action('checkIdentity', 'normal')
  action('recordFindings', 'normal')
  // Keep high-priority checks first and always close with documentation,
  // including when complex family context produces more than six candidates.
  for (const clue of [...actions.slice(0, -1).slice(0, 5), actions[actions.length - 1]]) add(clue)
  const known = relation !== 'self' && targetIds.size > 0
  const key = relation === 'father' ? 'knownFather' : relation === 'mother' ? 'knownMother'
    : relation === 'child' ? 'knownChild' : 'knownSpouse'
  return {
    zoneTitle: t('board.wizard.zoneTitle', { name, relation: relation === 'self' ? v('rel.self') : t(`board.wizard.rel.${relation}`) }),
    questionKind: relation === 'self' || known ? 'note' : 'mystery',
    mysteryLabel: relation === 'self' ? v('question.self', { name, event })
      : known ? v(`question.${key}`, { name }) : t(`board.wizard.mystery.${relation}`, { name }),
    mysteryContent: v(`questionContent.${relation === 'self' ? 'self' : known ? 'verify' : 'missing'}`),
    alerts, familyId: selected?.id,
    anchor: { id: anchor.id, label: name },
    anchorEdgeLabel: v('edge.anchor'),
    columnTitles: { people: v('column.people'), sources: v('column.sources'), actions: v('column.actions') },
    clues: [...clues.values()]
  }
}
