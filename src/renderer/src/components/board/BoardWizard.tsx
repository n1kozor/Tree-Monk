import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useReactFlow } from '@xyflow/react'
import { toast } from 'sonner'
import { ArrowLeft, ArrowRight, Baby, Bird, Check, ChevronDown, ClipboardList, FileSearch, FileText, HeartHandshake, History, Info, Loader2, Search, ShieldAlert, UserRound, Users, Wand2 } from 'lucide-react'
import type { CitationDetail, DocumentRecord, Family, Person, ResearchLog } from '@shared/types'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { useAppStore } from '@/store/useAppStore'
import { useBoardStore } from './useBoardStore'
import { buildInvestigationPlan, type InvestigationClue, type WizardFocus, type WizardRelation } from '@/lib/boardWizard'
import { cn, fullName, yearOf } from '@/lib/utils'
import { norm } from '@/lib/nameMatch'
import { aliasMap, personScore } from '@/lib/personSearch'

const RELATIONS: { id: WizardRelation; icon: typeof Baby; focus: WizardFocus }[] = [
  { id: 'father', icon: UserRound, focus: 'birth' }, { id: 'mother', icon: UserRound, focus: 'birth' },
  { id: 'spouse', icon: HeartHandshake, focus: 'marriage' }, { id: 'child', icon: Baby, focus: 'birth' },
  { id: 'self', icon: FileSearch, focus: 'birth' }
]
const FOCUSES: { id: WizardFocus; icon: typeof Baby }[] = [
  { id: 'birth', icon: Baby }, { id: 'marriage', icon: HeartHandshake }, { id: 'death', icon: Bird }
]
type Category = InvestigationClue['category']
const CATEGORIES: { id: Category; icon: typeof Baby }[] = [
  { id: 'actions', icon: ClipboardList }, { id: 'people', icon: Users },
  { id: 'facts', icon: FileText }, { id: 'sources', icon: FileSearch }, { id: 'research', icon: History }
]
type Evidence = { personId: string; documents: DocumentRecord[]; logs: ResearchLog[]; citations: CitationDetail[] }
const MAX_RESULTS = 40
const ui = (key: string): string => `board.wizard.v2.ui.${key}`
const relationKey = (relation: WizardRelation): string => relation === 'self' ? 'board.wizard.v2.rel.self' : `board.wizard.rel.${relation}`
const description = (person: Person): string => [
  [yearOf(person.birthDate), yearOf(person.deathDate)].join('–').replace(/^–$/, ''), person.birthPlace?.trim()
].filter(Boolean).join(' · ')
const clueDetail = (clue: InvestigationClue): string => {
  const content = clue.content ?? ''
  if (clue.reason && content.startsWith(clue.reason)) return content.slice(clue.reason.length).trim()
  return clue.label ? content : content.split('\n').slice(1).join('\n')
}

function suggestedGoal(person: Person | undefined, families: Family[], byId: Map<string, Person>): WizardRelation {
  if (!person) return 'self'
  const parents = families.filter(family => family.childIds.includes(person.id))
  if (!parents.some(family => family.husbandId && byId.has(family.husbandId))) return 'father'
  if (!parents.some(family => family.wifeId && byId.has(family.wifeId))) return 'mother'
  return 'self'
}

export function BoardWizard({ open, onOpenChange, spawnAt }: {
  open: boolean; onOpenChange: (value: boolean) => void; spawnAt: () => { x: number; y: number }
}): JSX.Element {
  const { t } = useTranslation()
  const people = useAppStore(s => s.people)
  const families = useAppStore(s => s.families)
  const peopleById = useAppStore(s => s.peopleById)
  const aliases = useAppStore(s => s.aliases)
  const defaultRoot = useAppStore(s => s.defaultRootId)
  const treeRoot = useAppStore(s => s.treeRootId)
  const selectedPerson = useAppStore(s => s.selectedPersonId)
  const assemble = useBoardStore(s => s.assembleInvestigation)
  const boardId = useBoardStore(s => s.currentBoardId)
  const boards = useBoardStore(s => s.boards)
  const { fitView } = useReactFlow()
  const [step, setStep] = useState<1 | 2>(1)
  const [anchorId, setAnchorId] = useState('')
  const [relation, setRelation] = useState<WizardRelation>('father')
  const [focus, setFocus] = useState<WizardFocus>('birth')
  const [familyId, setFamilyId] = useState('')
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [evidence, setEvidence] = useState<Evidence | null>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [retry, setRetry] = useState(0)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [collapsed, setCollapsed] = useState<Set<Category>>(new Set(['sources', 'research']))
  const [question, setQuestion] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const goalTouched = useRef(false)
  const selectionKey = useRef('')
  const saving = useRef(false)
  const opened = useRef(false)
  const anchor = peopleById.get(anchorId)

  useEffect(() => {
    if (open && !opened.current) {
      const initial = [selectedPerson, treeRoot, defaultRoot].find(id => id && peopleById.has(id)) || people[0]?.id || ''
      setAnchorId(initial); setRelation(suggestedGoal(peopleById.get(initial), families, peopleById))
      setStep(1); setFocus('birth'); setFamilyId(''); setQuery(''); setEvidence(null); setLoadState('loading')
      setQuestion(null); setSelectedIds(new Set()); setSaveError(false); setCollapsed(new Set(['sources', 'research']))
      selectionKey.current = ''; goalTouched.current = false
    }
    opened.current = open
  }, [open, people, peopleById, families, selectedPerson, treeRoot, defaultRoot])

  const aMap = useMemo(() => aliasMap(aliases), [aliases])
  const matches = useMemo(() => {
    const needle = deferredQuery.trim()
    if (!needle) {
      const initial = peopleById.get(anchorId)
      const list = initial ? [initial, ...people.filter(person => person.id !== initial.id)] : people
      return { people: list.slice(0, MAX_RESULTS), total: people.length }
    }
    const normalized = norm(needle)
    const found = people.map(person => ({ person, score: personScore(person, aMap.get(person.id) ?? [], needle) ||
      (normalized && norm(person.birthPlace ?? '').includes(normalized) ? 0.5 : 0) }))
      .filter(match => match.score > 0)
      .sort((a, b) => b.score - a.score || fullName(a.person).localeCompare(fullName(b.person)) || a.person.id.localeCompare(b.person.id))
    return { people: found.slice(0, MAX_RESULTS).map(match => match.person), total: found.length }
  }, [people, peopleById, anchorId, deferredQuery, aMap])

  const parentGoal = relation === 'father' || relation === 'mother'
  const contexts = useMemo(() => families.filter(family => parentGoal
    ? family.childIds.includes(anchorId)
    : family.husbandId === anchorId || family.wifeId === anchorId).sort((a, b) => a.id.localeCompare(b.id)), [families, anchorId, parentGoal])
  const chosenFamily = contexts.some(family => family.id === familyId) ? familyId : undefined
  const needsFamily = parentGoal && contexts.length > 1 && !chosenFamily
  const key = `${anchorId}:${relation}:${focus}:${chosenFamily ?? ''}`
  const plan = useMemo(() => anchor ? buildInvestigationPlan({
    relation, focus, familyId: chosenFamily, anchor, families, peopleById,
    documents: evidence?.personId === anchor.id ? evidence.documents : [],
    logs: evidence?.personId === anchor.id ? evidence.logs : [],
    citations: evidence?.personId === anchor.id ? evidence.citations : [], t
  }) : null, [anchor, relation, focus, chosenFamily, families, peopleById, evidence, t])

  useEffect(() => {
    if (!open || step !== 2 || !anchor || needsFamily) return
    let cancelled = false
    setLoadState('loading')
    Promise.all([window.api.documents.listForPerson(anchor.id), window.api.research.logsForPerson(anchor.id), window.api.research.citationsForPerson(anchor.id)])
      .then(([documents, logs, citations]) => {
        if (cancelled) return
        const next = buildInvestigationPlan({ relation, focus, familyId: chosenFamily, anchor, families, peopleById, documents, logs, citations, t })
        if (selectionKey.current !== key) {
          setSelectedIds(new Set(next.clues.filter(clue => clue.defaultSelected !== false).map(clue => clue.id)))
          selectionKey.current = key
        }
        setEvidence({ personId: anchor.id, documents, logs, citations }); setLoadState('ready')
      }).catch(() => { if (!cancelled) setLoadState('error') })
    return () => { cancelled = true }
  }, [open, step, anchor, needsFamily, key, relation, focus, chosenFamily, families, peopleById, retry, t])

  const selectedClues = plan?.clues.filter(clue => selectedIds.has(clue.id)) ?? []
  const destination = boards.find(board => board.id === boardId)?.name || t('board.title')
  const choosePerson = (id: string): void => {
    if (id === anchorId) return
    setAnchorId(id); setFamilyId(''); setQuestion(null); setEvidence(null); setSaveError(false)
    if (!goalTouched.current) setRelation(suggestedGoal(peopleById.get(id), families, peopleById))
  }
  const chooseGoal = (id: WizardRelation, nextFocus: WizardFocus): void => {
    goalTouched.current = true
    setRelation(id); setFocus(nextFocus); setFamilyId(''); setQuestion(null); setSaveError(false)
  }
  const toggleClue = (id: string): void => setSelectedIds(previous => {
    const next = new Set(previous)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })
  const create = async (): Promise<void> => {
    if (!plan || !anchor || loadState !== 'ready' || saving.current) return
    saving.current = true; setBusy(true); setSaveError(false)
    try {
      const ids = await assemble({ ...plan, mysteryLabel: question?.trim() || plan.mysteryLabel, clues: selectedClues }, spawnAt())
      onOpenChange(false)
      setTimeout(() => { void fitView({ nodes: ids.map(id => ({ id })), duration: 500, padding: 0.15 }) }, 80)
      toast.success(t('board.wizard.created'))
    } catch { setSaveError(true); toast.error(t(ui('saveError'))) }
    finally { saving.current = false; setBusy(false) }
  }
  const familyLabel = (family: Family): string => {
    const names = [family.husbandId, family.wifeId].map(id => id && peopleById.get(id)).filter((person): person is Person => !!person).map(fullName)
    const types = parentGoal ? [...new Set(Object.values(family.childRelations?.[anchorId] ?? {}).filter(Boolean))].map(type => t(`board.wizard.v2.type.${type}`)) : []
    return [names.join(' + ') || t('common.unknown'), family.marriageDate, ...types].filter(Boolean).join(' · ')
  }

  return <Dialog open={open} onOpenChange={value => { if (!saving.current) onOpenChange(value) }}>
    <DialogContent data-testid="board-wizard-dialog" data-stage={step} data-ready={step === 2 && loadState === 'ready'} hideClose={busy}
      className="flex h-[min(88vh,780px)] max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0">
      <DialogHeader className="shrink-0 border-b border-border px-6 pb-4 pt-5 pr-12">
        <DialogTitle className="flex items-center gap-2.5"><span className="rounded-xl bg-primary/10 p-2 text-primary"><Wand2 className="h-5 w-5" /></span>{t('board.wizard.title')}</DialogTitle>
        <DialogDescription>{t(ui('intro'))}</DialogDescription>
        <ol className="flex items-center gap-2 pt-2 text-xs" aria-label={t('board.wizard.step', { n: step, total: 2 })}>
          {[1, 2].map(value => <li key={value} aria-current={step === value ? 'step' : undefined} className={cn('flex items-center gap-2', step === value ? 'font-semibold text-primary' : 'text-muted-foreground')}>
            {value === 2 && <span className="mx-2 h-px w-8 bg-border" />}<span className={cn('flex h-5 w-5 items-center justify-center rounded-full text-[10px]', step === value ? 'bg-primary text-primary-foreground' : 'bg-muted')}>{step > value ? <Check className="h-3 w-3" /> : value}</span>{t(ui(value === 1 ? 'setup' : 'review'))}
          </li>)}
        </ol>
      </DialogHeader>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(230px,0.8fr)_minmax(0,1.4fr)] overflow-hidden max-sm:grid-cols-1 max-sm:overflow-y-auto">
        <aside className="flex min-h-0 flex-col gap-3 border-r border-border bg-muted/25 p-5 max-sm:min-h-[240px] max-sm:border-b max-sm:border-r-0">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t(ui('person'))}</h3>
          {step === 1 ? <>
            <div className="relative"><Search className="pointer-events-none absolute left-2.5 top-3 h-4 w-4 text-muted-foreground" /><Input data-testid="board-wizard-search" value={query} onChange={event => setQuery(event.target.value)} placeholder={t(ui('searchPlaceholder'))} aria-label={t(ui('searchPlaceholder'))} className="pl-9" /></div>
            <span className="text-[11px] text-muted-foreground" aria-live="polite">{t(ui('results'), { shown: matches.people.length, total: matches.total })}</span>
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto" aria-busy={query !== deferredQuery}>
              {matches.people.map(person => <button key={person.id} data-testid={`board-wizard-person-${person.id}`} aria-pressed={anchorId === person.id} onClick={() => choosePerson(person.id)} className={cn('flex w-full items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors', anchorId === person.id ? 'border-primary/50 bg-primary/10' : 'border-transparent hover:bg-accent')}>
                <PersonAvatar personId={person.id} name={fullName(person)} sex={person.sex} className="h-9 w-9 shrink-0 text-xs" /><span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{fullName(person) || t('common.untitled')}</span><span className="mt-0.5 block truncate text-[11px] text-muted-foreground" title={description(person)}>{description(person)}</span></span>{anchorId === person.id && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </button>)}
              {!matches.people.length && <p className="px-2 py-8 text-center text-sm text-muted-foreground" data-testid="board-wizard-no-results">{t(people.length ? ui('noMatches') : 'board.wizard.noPeople')}</p>}
            </div>
          </> : anchor && <>
            <div className="flex items-center gap-3"><PersonAvatar personId={anchor.id} name={fullName(anchor)} sex={anchor.sex} className="h-12 w-12 shrink-0" /><div className="min-w-0"><p className="break-words font-semibold">{fullName(anchor)}</p><p className="mt-1 break-words text-xs text-muted-foreground">{description(anchor)}</p></div></div>
            <div className="space-y-2 border-y border-border py-3 text-sm"><p className="font-medium">{t(relationKey(relation))}</p><p className="text-xs text-muted-foreground">{t(`board.wizard.focus.${focus}`)}</p>{chosenFamily && <p className="break-words text-xs text-muted-foreground">{familyLabel(contexts.find(family => family.id === chosenFamily)!)}</p>}</div>
            <p className="text-xs leading-relaxed text-muted-foreground">{t(ui('sourceScope'))}</p>
            {loadState === 'ready' && <div className="rounded-xl border border-primary/15 bg-primary/5 p-3"><p className="text-2xl font-semibold text-primary">{selectedClues.length}</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t(ui('caseSummary'), { count: selectedClues.length })}</p></div>}
            <p className="mt-auto break-words pt-3 text-xs text-muted-foreground">{t(ui('destination'), { name: destination })}</p>
          </>}
        </aside>
        <main className="min-h-0 space-y-5 overflow-y-auto p-5 max-sm:overflow-visible">
          {step === 1 ? <>
            <fieldset disabled={!anchor} className="space-y-3 disabled:opacity-50"><legend className="mb-2 text-sm font-semibold">{t(ui('goal'))}</legend><div className="grid grid-cols-2 gap-2">
              {RELATIONS.map(({ id, icon: Icon, focus: defaultFocus }) => <button key={id} type="button" data-testid={`board-wizard-goal-${id}`} aria-pressed={relation === id} onClick={() => chooseGoal(id, defaultFocus)} className={cn('flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors', id === 'self' && 'col-span-2', relation === id ? 'border-primary bg-primary/5 ring-1 ring-primary/20' : 'border-border hover:bg-accent')}>
                <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', relation === id ? 'text-primary' : 'text-muted-foreground')} /><span className="min-w-0"><span className="block text-sm font-semibold">{t(relationKey(id))}</span><span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{t(ui(`${id}Help`))}</span></span>
              </button>)}
            </div></fieldset>
            <fieldset disabled={!anchor}><legend className="mb-2 text-sm font-semibold">{t(ui('focus'))}</legend><div className="flex flex-wrap gap-2">
              {FOCUSES.map(({ id, icon: Icon }) => <button type="button" key={id} data-testid={`board-wizard-focus-${id}`} aria-pressed={focus === id} onClick={() => { setFocus(id); setQuestion(null) }} className={cn('flex items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium', focus === id ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-accent')}><Icon className="h-3.5 w-3.5" />{t(`board.wizard.focus.${id}`)}</button>)}
            </div><p className="mt-2 text-xs leading-relaxed text-muted-foreground">{t(ui('focusHint'))}</p></fieldset>
            {contexts.length > 1 && <label className="block space-y-2 text-sm font-medium"><span>{t(ui('family'))}</span><select data-testid="board-wizard-family" className="h-10 w-full rounded-lg border border-input bg-background px-2 text-sm" value={chosenFamily ?? ''} onChange={event => { setFamilyId(event.target.value); setQuestion(null) }}>
              <option value="">{t(ui(parentGoal ? 'chooseFamily' : 'allFamilies'))}</option>{contexts.map((family, index) => <option key={family.id} value={family.id}>{index + 1}. {familyLabel(family)}</option>)}
            </select>{needsFamily && <span className="block text-xs font-normal text-amber-700 dark:text-amber-300">{t(ui('familyHint'))}</span>}</label>}
            {plan && !needsFamily && <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/30 p-3 text-sm"><Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><div><p className="font-medium">{plan.mysteryLabel}</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{plan.mysteryContent}</p></div></div>}
          </> : loadState === 'loading' ? <div role="status" className="flex h-full min-h-40 flex-col items-center justify-center gap-3 text-center text-sm text-muted-foreground"><Loader2 className="h-7 w-7 animate-spin text-primary" />{t(ui('loading'))}</div>
            : loadState === 'error' ? <div role="alert" className="space-y-4 rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-sm"><p>{t(ui('loadError'))}</p><Button variant="outline" onClick={() => setRetry(value => value + 1)} data-testid="board-wizard-retry">{t(ui('retry'))}</Button></div>
              : plan && <>
                <label className="block space-y-2"><span className="text-sm font-semibold">{t(ui('question'))}</span><textarea data-testid="board-wizard-question" className="min-h-20 w-full resize-y rounded-xl border border-input bg-background p-3 text-sm outline-none focus:ring-2 focus:ring-ring" value={question ?? plan.mysteryLabel} placeholder={plan.mysteryLabel} maxLength={240} onChange={event => setQuestion(event.target.value)} disabled={busy} /><span className="block text-xs text-muted-foreground">{t(ui('questionHint'))}</span></label>
                {plan.alerts.length > 0 && <div className="space-y-2" data-testid="board-wizard-alerts">{plan.alerts.map(alert => <div key={alert.id} className={cn('flex gap-2 rounded-lg border p-3 text-xs leading-relaxed', alert.severity === 'warning' ? 'border-amber-500/25 bg-amber-500/10' : 'border-border bg-muted/40')}><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /><p>{alert.text}</p></div>)}</div>}
                <div><h3 className="text-sm font-semibold">{t(ui('selection'))}</h3><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t(ui('selectionHint'))}</p></div>
                <div className="space-y-3">{CATEGORIES.map(({ id: category, icon: Icon }) => {
                  const clues = plan.clues.filter(clue => clue.category === category)
                  if (!clues.length) return null
                  const checked = clues.filter(clue => selectedIds.has(clue.id)).length
                  return <section key={category} data-testid={`board-wizard-category-${category}`} className="overflow-hidden rounded-xl border border-border">
                    <div className="flex items-center gap-2 bg-muted/35 px-3 py-2.5"><input type="checkbox" className="h-4 w-4 shrink-0 accent-primary" aria-label={t(ui('selectGroup'), { category: t(ui(category)) })} checked={checked === clues.length} ref={element => { if (element) element.indeterminate = checked > 0 && checked < clues.length }} disabled={busy} onChange={() => setSelectedIds(previous => { const next = new Set(previous); clues.forEach(clue => { if (checked === clues.length) next.delete(clue.id); else next.add(clue.id) }); return next })} />
                      <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-semibold" aria-label={t(ui('expandGroup'), { category: t(ui(category)) })} aria-expanded={!collapsed.has(category)} onClick={() => setCollapsed(previous => { const next = new Set(previous); if (next.has(category)) next.delete(category); else next.add(category); return next })}><Icon className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="flex-1">{t(ui(category))}</span><span className="text-xs font-normal tabular-nums text-muted-foreground">{checked}/{clues.length}</span><ChevronDown className={cn('h-4 w-4 transition-transform', !collapsed.has(category) && 'rotate-180')} /></button>
                    </div>
                    {!collapsed.has(category) && <div className="divide-y divide-border">{clues.map(clue => <label key={clue.id} className={cn('flex cursor-pointer items-start gap-3 p-3 transition-colors hover:bg-accent/40', !selectedIds.has(clue.id) && 'opacity-60')}>
                      <input data-testid={`board-wizard-clue-${clue.id}`} type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-primary" checked={selectedIds.has(clue.id)} disabled={busy} onChange={() => toggleClue(clue.id)} /><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span className="break-words text-sm font-medium">{clue.label || clue.content?.split('\n')[0] || t('board.addNote')}</span>{clue.priority === 'high' && <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-200">{t(ui('highPriority'))}</span>}</span>
                        {clue.reason && <span className="mt-1 block whitespace-pre-line text-xs leading-relaxed text-muted-foreground">{clue.reason}</span>}{clueDetail(clue) && <span className="mt-1 block max-h-36 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">{clueDetail(clue)}</span>}
                      </span>
                    </label>)}</div>}
                  </section>
                })}</div>
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setSelectedIds(new Set(plan.clues.filter(clue => clue.defaultSelected !== false).map(clue => clue.id)))}>{t(ui('restoreSelection'))}</Button>
                {!selectedClues.length && <p className="text-xs text-muted-foreground">{t(ui('emptySelection'))}</p>}
              </>}
        </main>
      </div>
      <footer className="shrink-0 space-y-2 border-t border-border bg-background/70 px-5 py-4">
        {saveError && <p role="alert" className="text-sm text-destructive">{t(ui('saveError'))}</p>}
        <div className="flex items-center justify-between gap-3 max-sm:flex-col-reverse"><Button variant="ghost" className="max-sm:h-auto max-sm:min-h-9 max-sm:w-full max-sm:whitespace-normal" disabled={busy} onClick={() => step === 1 ? onOpenChange(false) : setStep(1)} data-testid="board-wizard-back">{step === 2 && <ArrowLeft className="mr-2 h-4 w-4 shrink-0" />}{t(step === 1 ? 'common.cancel' : 'common.back')}</Button>
          {step === 1 ? <Button className="max-sm:h-auto max-sm:min-h-9 max-sm:w-full max-sm:whitespace-normal" data-testid="board-wizard-preview" disabled={!anchor || needsFamily} onClick={() => { setLoadState('loading'); setSaveError(false); setStep(2) }}>{t(ui('preview'))}<ArrowRight className="ml-2 h-4 w-4 shrink-0" /></Button>
            : <Button className="max-sm:h-auto max-sm:min-h-9 max-sm:w-full max-sm:whitespace-normal" data-testid="board-wizard-create" disabled={busy || loadState !== 'ready' || !plan} onClick={() => void create()}>{busy ? <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" /> : <ClipboardList className="mr-2 h-4 w-4 shrink-0" />}{t(ui(busy ? 'saving' : 'create'))}</Button>}
        </div>
      </footer>
    </DialogContent>
  </Dialog>
}
