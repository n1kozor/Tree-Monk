import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Baby, Bird, FileSearch, HeartHandshake, Loader2, UserRound, Wand2, type LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ExistingPersonPicker } from '@/components/common/ExistingPersonPicker'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Field } from '@/components/ui/label'
import { Notice } from '@/components/ui/notice'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { StepBar } from '@/components/ui/step-bar'
import { Textarea } from '@/components/ui/textarea'
import { useDateFormat } from '@/hooks/useDateFormat'
import {
  buildInvestigationPlan,
  type InvestigationCategory,
  type InvestigationClue,
  type WizardFocus,
  type WizardRelation
} from '@/lib/boardWizard'
import { cn, fullName, lifeYears } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import type { CitationDetail, DocumentRecord, Family, Person, ResearchLog } from '@shared/types'
import { useBoardName, useBoardStore } from './useBoardStore'
import { WizardPlan } from './WizardPlan'

/** What can be asked about somebody, and the event that says most about it. */
const GOALS: { id: WizardRelation; icon: LucideIcon; focus: WizardFocus }[] = [
  { id: 'father', icon: UserRound, focus: 'birth' },
  { id: 'mother', icon: UserRound, focus: 'birth' },
  { id: 'spouse', icon: HeartHandshake, focus: 'marriage' },
  { id: 'child', icon: Baby, focus: 'birth' },
  { id: 'self', icon: FileSearch, focus: 'birth' }
]
const EVENTS: { id: WizardFocus; icon: LucideIcon }[] = [
  { id: 'birth', icon: Baby },
  { id: 'marriage', icon: HeartHandshake },
  { id: 'death', icon: Bird }
]

interface Records {
  documents: DocumentRecord[]
  logs: ResearchLog[]
  citations: CitationDetail[]
}
const NO_RECORDS: Records = { documents: [], logs: [], citations: [] }

interface WizardProps {
  onClose: () => void
  spawnAt: () => { x: number; y: number }
  /** The new cards are on the board. */
  onCreated: (nodeIds: string[]) => void
}

/** Puts together a board to answer one question about somebody: what is known, what to look up next. */
export function BoardWizard({ open, onClose, ...props }: WizardProps & { open: boolean }): JSX.Element {
  const [saving, setSaving] = useState(false)
  return (
    <Dialog open={open} onOpenChange={() => !saving && onClose()}>
      <DialogContent hideClose={saving} className="flex h-[46rem] max-w-4xl flex-col">
        <Steps {...props} onClose={onClose} saving={saving} setSaving={setSaving} />
      </DialogContent>
    </Dialog>
  )
}

function Steps({
  onClose,
  spawnAt,
  onCreated,
  saving,
  setSaving
}: WizardProps & { saving: boolean; setSaving: (saving: boolean) => void }): JSX.Element {
  const { t } = useTranslation()
  const ui = (key: string, values: Record<string, unknown> = {}): string => t(`board.wizard.v2.ui.${key}`, values)
  const formatDate = useDateFormat()
  const boardName = useBoardName()
  const { families, peopleById } = useAppStore()
  const { boards, currentBoardId, assembleInvestigation } = useBoardStore()

  /** The first thing nobody knows about them yet. */
  const suggestedGoal = (id: string): WizardRelation => {
    const parents = families.filter((f) => f.childIds.includes(id))
    if (!parents.some((f) => f.husbandId && peopleById.has(f.husbandId))) return 'father'
    if (!parents.some((f) => f.wifeId && peopleById.has(f.wifeId))) return 'mother'
    return 'self'
  }

  const [step, setStep] = useState<1 | 2>(1)
  const [personId, setPersonId] = useState(() => {
    const { selectedPersonId, treeRootId, defaultRootId, people } = useAppStore.getState()
    return [selectedPersonId, treeRootId, defaultRootId].find((id) => id && peopleById.has(id)) ?? people[0]?.id ?? ''
  })
  /** What is asked, once somebody has said so. Until then it follows the person. */
  const [goal, setGoal] = useState<WizardRelation>()
  const relation = goal ?? suggestedGoal(personId)
  const [focus, setFocus] = useState<WizardFocus>('birth')
  const [familyId, setFamilyId] = useState('')
  const [question, setQuestion] = useState<string>()
  /** Cards ticked or unticked against the suggestion. */
  const [choices, setChoices] = useState<Record<string, boolean>>({})
  const [folded, setFolded] = useState<InvestigationCategory[]>(['sources', 'research'])
  const [records, setRecords] = useState<Records | 'failed'>()
  const [attempt, setAttempt] = useState(0)
  const [saveFailed, setSaveFailed] = useState(false)

  const person = peopleById.get(personId)
  const ready = step === 2 && !!records && records !== 'failed'

  const back = (): void => {
    setStep(1)
    setRecords(undefined)
  }
  const retry = (): void => {
    setRecords(undefined)
    setAttempt(attempt + 1)
  }
  /** Another subject makes another plan. */
  const startOver = (): void => {
    setQuestion(undefined)
    setChoices({})
    setSaveFailed(false)
  }

  // What is attached to the person is read when the plan is looked at.
  useEffect(() => {
    if (step === 1) return
    let current = true
    Promise.all([
      window.api.documents.listForPerson(personId),
      window.api.research.logsForPerson(personId),
      window.api.research.citationsForPerson(personId)
    ])
      .then(([documents, logs, citations]) => current && setRecords({ documents, logs, citations }))
      .catch(() => current && setRecords('failed'))
    return () => {
      current = false
    }
  }, [step, personId, attempt])

  const aboutParents = relation === 'father' || relation === 'mother'
  const unions = useMemo(
    () =>
      families.filter((f) =>
        aboutParents ? f.childIds.includes(personId) : f.husbandId === personId || f.wifeId === personId
      ),
    [families, personId, aboutParents]
  )
  const family = unions.find((f) => f.id === familyId)
  const familyMissing = aboutParents && unions.length > 1 && !family
  const familyName = (f: Family): string => {
    const couple = [f.husbandId, f.wifeId].map((id) => id && peopleById.get(id)).filter((p): p is Person => !!p)
    const kinds = aboutParents ? Object.values(f.childRelations?.[personId] ?? {}).filter(Boolean) : []
    return [
      couple.map(fullName).join(' + ') || t('common.unknown'),
      f.marriageDate && formatDate(f.marriageDate),
      ...[...new Set(kinds)].map((kind) => t(`board.wizard.v2.type.${kind}`))
    ]
      .filter(Boolean)
      .join(' · ')
  }

  const plan = useMemo(
    () =>
      person &&
      buildInvestigationPlan({
        relation,
        focus,
        familyId: family?.id,
        anchor: person,
        families,
        peopleById,
        ...(records && records !== 'failed' ? records : NO_RECORDS),
        t,
        formatDate
      }),
    [person, relation, focus, family, families, peopleById, records, t, formatDate]
  )
  const isChosen = (clue: InvestigationClue): boolean => choices[clue.id] ?? clue.defaultSelected !== false
  const chosen = plan?.clues.filter(isChosen) ?? []

  const goalName = (id: WizardRelation): string =>
    t(id === 'self' ? 'board.wizard.v2.rel.self' : `board.wizard.rel.${id}`)

  const create = async (): Promise<void> => {
    if (!plan) return
    setSaving(true)
    setSaveFailed(false)
    try {
      const ids = await assembleInvestigation(
        { ...plan, mysteryLabel: question?.trim() || plan.mysteryLabel, clues: chosen },
        spawnAt()
      )
      onClose()
      onCreated(ids)
      toast.success(t('board.wizard.created'))
    } catch {
      setSaveFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      data-testid="board-wizard-dialog"
      data-stage={step}
      data-ready={ready}
      className="flex min-h-0 flex-1 flex-col gap-4"
    >
      <DialogHeader icon={Wand2} title={t('board.wizard.title')} note={ui(step === 1 ? 'intro' : 'sourceScope')} />
      <StepBar step={step} of={2} />

      {step === 1 ? (
        <div className="flex min-h-0 flex-1 gap-6">
          <div className="flex w-72 shrink-0 flex-col gap-2">
            <h3 className="tm-heading">{ui('person')}</h3>
            <ExistingPersonPicker
              data-testid="board-wizard"
              value={personId}
              placeholder={ui('searchPlaceholder')}
              className="max-h-none flex-1"
              onPick={(p) => {
                setPersonId(p.id)
                setFamilyId('')
                startOver()
              }}
            />
          </div>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto">
            <div className="space-y-2">
              <h3 className="tm-heading">{ui('goal')}</h3>
              <div className="grid grid-cols-2 gap-2">
                {GOALS.map(({ id, icon: Icon, focus: event }) => (
                  <button
                    key={id}
                    type="button"
                    disabled={!person}
                    aria-pressed={relation === id}
                    data-testid={`board-wizard-goal-${id}`}
                    onClick={() => {
                      setGoal(id)
                      setFocus(event)
                      setFamilyId('')
                      startOver()
                    }}
                    className={cn(
                      'flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
                      id === 'self' && 'col-span-2',
                      relation === id ? 'tm-chosen border-primary/50' : 'border-border bg-card hover:border-foreground/25'
                    )}
                  >
                    <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium leading-5">{goalName(id)}</span>
                      <span className="block text-xs leading-4 text-muted-foreground">{ui(`${id}Help`)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <Field label={ui('focus')} note={ui('focusHint')}>
              <Segmented
                fill
                aria-label={ui('focus')}
                value={focus}
                options={EVENTS.map(({ id, icon: Icon }) => ({
                  value: id,
                  label: t(`board.wizard.focus.${id}`),
                  icon: <Icon className="h-4 w-4" />,
                  disabled: !person,
                  testId: `board-wizard-focus-${id}`
                }))}
                onChange={(event) => {
                  setFocus(event)
                  startOver()
                }}
              />
            </Field>

            {unions.length > 1 && (
              <Field label={ui('family')} note={familyMissing && ui('familyHint')}>
                <Select
                  className="w-full"
                  label={ui('family')}
                  data-testid="board-wizard-family"
                  value={family?.id ?? ''}
                  options={[
                    { value: '', label: ui(aboutParents ? 'chooseFamily' : 'allFamilies') },
                    ...unions.map((f) => ({ value: f.id, label: familyName(f) }))
                  ]}
                  onChange={(id) => {
                    setFamilyId(id)
                    startOver()
                  }}
                />
              </Field>
            )}

            {plan && !familyMissing && (
              <Notice kind="info">
                <p className="font-medium text-foreground">{plan.mysteryLabel}</p>
                <p>{plan.mysteryContent}</p>
              </Notice>
            )}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 gap-6">
          {person && plan && (
            <div className="w-72 shrink-0 space-y-4 overflow-y-auto">
              <div className="flex items-center gap-3">
                <PersonAvatar personId={person.id} name={fullName(person)} sex={person.sex} className="h-11 w-11" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{fullName(person)}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[lifeYears(person), person.birthPlace].filter(Boolean).join(' · ')}
                  </p>
                </div>
              </div>
              <p className="text-[13px] leading-5 text-muted-foreground">
                {[goalName(relation), t(`board.wizard.focus.${focus}`), family && familyName(family)]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <Field label={ui('question')} note={ui('questionHint')}>
                <Textarea
                  rows={4}
                  maxLength={240}
                  disabled={saving}
                  data-testid="board-wizard-question"
                  aria-label={ui('question')}
                  placeholder={plan.mysteryLabel}
                  value={question ?? plan.mysteryLabel}
                  onChange={(e) => setQuestion(e.target.value)}
                />
              </Field>
              {plan.alerts.length > 0 && (
                <div className="space-y-2" data-testid="board-wizard-alerts">
                  {plan.alerts.map(({ id, severity, text }) => (
                    <Notice key={id} kind={severity}>
                      {text}
                    </Notice>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
            {!records && (
              <p role="status" className="flex h-full items-center justify-center gap-2 text-[13px] text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                {ui('loading')}
              </p>
            )}
            {records === 'failed' && (
              <div role="alert" className="space-y-3">
                <Notice>{ui('loadError')}</Notice>
                <Button variant="outline" onClick={retry} data-testid="board-wizard-retry">
                  {ui('retry')}
                </Button>
              </div>
            )}
            {ready && plan && (
              <WizardPlan
                clues={plan.clues}
                folded={folded}
                onFold={setFolded}
                isChosen={isChosen}
                onChoose={(clues, on) =>
                  setChoices({ ...choices, ...Object.fromEntries(clues.map((clue) => [clue.id, on])) })
                }
                onReset={Object.keys(choices).length ? () => setChoices({}) : undefined}
                disabled={saving}
              />
            )}
          </div>
        </div>
      )}

      {saveFailed && (
        <div role="alert">
          <Notice>{ui('saveError')}</Notice>
        </div>
      )}
      <DialogFooter className="items-center">
        {ready && (
          <span className="mr-auto min-w-0 truncate text-[13px] text-muted-foreground">
            {ui('selectedCards', { count: chosen.length })} · {boardName(boards.find((b) => b.id === currentBoardId))}
          </span>
        )}
        <Button
          variant="outline"
          disabled={saving}
          onClick={step === 1 ? onClose : back}
          data-testid="board-wizard-back"
        >
          {t(step === 1 ? 'common.cancel' : 'common.back')}
        </Button>
        {step === 1 ? (
          <Button disabled={!person || familyMissing} onClick={() => setStep(2)} data-testid="board-wizard-preview">
            {ui('preview')}
          </Button>
        ) : (
          <Button busy={saving} disabled={!ready} onClick={() => void create()} data-testid="board-wizard-create">
            {ui('create')}
          </Button>
        )}
      </DialogFooter>
    </div>
  )
}
