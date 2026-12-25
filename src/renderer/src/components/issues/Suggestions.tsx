import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Check, CircleCheck, ListChecks, RotateCcw, Sparkles } from 'lucide-react'
import { religionConceptOf } from '@shared/religionConcepts'
import type { ValueGroup, ValueKind } from '@shared/types'
import { valueKey } from '@shared/valueGrouping'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { EmptyState } from '@/components/common/EmptyState'
import { PageBody } from '@/components/layout/Page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardHeader } from '@/components/ui/card'
import { ListRow } from '@/components/ui/list-row'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useIssues } from '@/store/useIssues'
import { TargetPicker, UnifyPreview, spelling, type Target } from './unifyParts'
import { useUnify } from './useUnify'
import { KIND_ICON, quoteList } from './issuesShared'

/** The groups next in line that are shown. */
const NEXT = 12

const others = (group: ValueGroup): string[] => group.variants.map((v) => v.value).filter((v) => v !== group.suggested)

/** Asks about one group of spellings after the other whether they mean the same. */
export function Suggestions({ kind, onShowAll }: { kind: ValueKind; onShowAll: () => void }): JSX.Element {
  const { t, i18n } = useTranslation()
  const refreshAll = useAppStore((s) => s.refreshAll)
  const { spellings, countSpellings } = useIssues()
  const unify = useUnify(kind)

  const [groups, setGroups] = useState<ValueGroup[] | null>(null)
  const [answers, setAnswers] = useState<ReadonlyMap<string, 'merged' | 'hidden' | 'skipped'>>(new Map())
  const [chosen, setChosen] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [askAll, setAskAll] = useState(false)

  const load = useCallback(
    () =>
      window.api.values
        .suggestions(kind, i18n.language)
        .then(setGroups)
        .catch(() => setGroups([])),
    [kind, i18n.language]
  )
  // `spellings` is counted again whenever the tree has changed.
  useEffect(() => void load(), [load, spellings])

  const answer = (key: string, how?: 'merged' | 'hidden' | 'skipped'): void =>
    setAnswers((all) => {
      const next = new Map(all)
      if (how) next.set(key, how)
      else next.delete(key)
      return next
    })
  const queue = (groups ?? []).filter((g) => !g.skipped && !answers.has(g.key))
  const skipped = (groups ?? []).filter((g) => g.skipped).length
  const current = queue.find((g) => g.key === chosen) ?? queue[0]
  const next = queue.filter((g) => g !== current)
  const sure = queue.filter((g) => g.confidence === 'same')
  const given = (how: string): number => [...answers.values()].filter((a) => a === how).length

  const during = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true)
    try {
      await work()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
      await load()
    }
  }

  const merge = (group: ValueGroup, from: string[], to: string): Promise<void> =>
    during(async () => {
      await unify(from, to, () => answer(group.key))
      answer(group.key, 'merged')
      // Some of its spellings were left out: they are fine as they are.
      const left = group.variants.map((v) => v.value).filter((value) => value !== to && !from.includes(value))
      if (!left.length) return
      await window.api.values.skip(kind, [to, ...left])
      await countSpellings(i18n.language)
    })

  const skip = (group: ValueGroup): Promise<void> =>
    during(async () => {
      await window.api.values.skip(
        kind,
        group.variants.map((v) => v.value)
      )
      answer(group.key, 'skipped')
      await countSpellings(i18n.language)
    })

  const askAgain = (): Promise<void> =>
    during(async () => {
      await window.api.values.unskip(kind)
      setAnswers(new Map([...answers].filter(([, how]) => how !== 'skipped')))
      await countSpellings(i18n.language)
    })

  const hide = (group: ValueGroup): Promise<void> =>
    during(async () => {
      await window.api.values.dismiss(kind, group.key)
      answer(group.key, 'hidden')
      toast.success(t('issues.groupHidden'))
      await countSpellings(i18n.language)
    })

  /** Each group stays an entry of its own in the history. */
  const mergeSure = (): Promise<void> =>
    during(async () => {
      const progress = toast.loading(t('issues.cleanup.applyAllSureRunning', { count: sure.length }))
      let fields = 0
      try {
        for (const group of sure) {
          fields += (await window.api.values.merge(kind, others(group), group.suggested)).changed
          answer(group.key, 'merged')
        }
        toast.success(t('issues.cleanup.applyAllSureDone', { count: sure.length }), {
          id: progress,
          description: `${t('issues.cleanup.fields', { count: fields })} · ${t('issues.cleanup.applyAllSureUndo')}`
        })
      } catch (e) {
        toast.dismiss(progress)
        throw e
      } finally {
        await refreshAll()
      }
    })

  if (!groups) return <PageBody>{null}</PageBody>

  const showAll = (
    <Button variant="outline" onClick={onShowAll}>
      <ListChecks />
      {t('issues.cleanup.modeAll')}
    </Button>
  )
  const review = skipped > 0 && (
    <Button variant="outline" disabled={busy} onClick={() => void askAgain()} data-testid="cleanup-ask-again">
      <RotateCcw />
      {t('issues.cleanup.reviewSkipped', { count: skipped })}
    </Button>
  )
  if (!current)
    return answers.size === 0 ? (
      <EmptyState
        icon={CircleCheck}
        title={t('issues.cleanup.noneTitle')}
        note={t(skipped ? 'issues.cleanup.skipHint' : 'issues.cleanup.noneBody')}
      >
        {review}
        {showAll}
      </EmptyState>
    ) : (
      <EmptyState
        icon={CircleCheck}
        title={t('issues.cleanup.doneTitle')}
        note={[
          t('issues.cleanup.doneMerged', { count: given('merged') }),
          t('issues.cleanup.doneHidden', { count: given('hidden') })
        ].join(' · ')}
      >
        {review}
        {showAll}
      </EmptyState>
    )

  return (
    <PageBody className="flex flex-col gap-4 xl:flex-row xl:items-start">
      <Question
        key={current.key}
        group={current}
        kind={kind}
        busy={busy}
        onMerge={(from, to) => void merge(current, from, to)}
        onSkip={() => void skip(current)}
        onHide={() => void hide(current)}
      />

      <Card className="shrink-0 xl:w-80">
        <div className="space-y-3 px-5 pb-3 pt-4">
          <p className="text-sm font-semibold tabular-nums">
            {t('issues.cleanup.step', { n: answers.size + 1, total: answers.size + queue.length })}
          </p>
          <div className="h-1.5 overflow-hidden rounded-full bg-foreground/[0.08]">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{ width: `${(answers.size / (answers.size + queue.length)) * 100}%` }}
            />
          </div>
          {sure.length > 1 && (
            <Button variant="outline" size="sm" className="w-full" disabled={busy} onClick={() => setAskAll(true)}>
              <Sparkles />
              {t('issues.cleanup.applyAllSure', { count: sure.length })}
            </Button>
          )}
        </div>
        {next.length > 0 && (
          <div className="border-t border-border/50 px-2 pb-2 pt-3">
            <p className="px-3 pb-1 text-xs font-medium text-muted-foreground">
              {t('issues.cleanup.upNext', { count: next.length })}
            </p>
            {next.slice(0, NEXT).map((group) => (
              <ListRow key={group.key} onClick={() => setChosen(group.key)} className="py-1.5">
                <span className="truncate">{group.variants.map((v) => v.value).join(' · ')}</span>
              </ListRow>
            ))}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={askAll}
        onOpenChange={setAskAll}
        title={t('issues.cleanup.applyAllSureTitle')}
        confirmLabel={t('issues.cleanup.applyAllSure', { count: sure.length })}
        destructive={false}
        onConfirm={() => void mergeSure()}
      >
        <p>{t('issues.cleanup.applyAllSureBody')}</p>
        <div className="tm-card mt-3 max-h-56 space-y-1 overflow-y-auto px-3 py-2 text-[13px]">
          {sure.map((group) => (
            <p key={group.key} className="truncate">
              <span className="text-muted-foreground">{quoteList(t, others(group))}</span> →{' '}
              <span className="font-semibold">{quoteList(t, [group.suggested])}</span>
            </p>
          ))}
        </div>
      </ConfirmDialog>
    </PageBody>
  )
}

/** One group: which of its spellings change, and into what. */
function Question({
  group,
  kind,
  busy,
  onMerge,
  onSkip,
  onHide
}: {
  group: ValueGroup
  kind: ValueKind
  busy: boolean
  onMerge: (from: string[], to: string) => void
  onSkip: () => void
  onHide: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const [target, setTarget] = useState<Target>({ offered: group.suggested, own: '' })
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set())

  const to = spelling(target)
  const from = group.variants.filter((v) => v.value !== to && !left.has(v.value))
  const fields = from.reduce((sum, v) => sum + v.count, 0)
  const sure = group.confidence === 'same'
  /** Spellings that are in the group only because one letter of them differs. */
  const maybeTypo = (value: string): boolean =>
    (kind === 'religion' && !!religionConceptOf(value)?.typo) ||
    (group.reason === 'typo' && valueKey(kind, value) !== valueKey(kind, group.suggested))

  return (
    <Card className="min-w-0 flex-1">
      <CardHeader
        icon={KIND_ICON[kind]}
        title={t('issues.cleanup.question')}
        note={t(`issues.cleanup.reason.${group.reason}`)}
      >
        <Badge tone={sure ? 'brand' : 'time'}>{t(sure ? 'issues.cleanup.sure' : 'issues.cleanup.check')}</Badge>
      </CardHeader>

      <div className="space-y-4 px-5 pb-4 pt-2">
        <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
          <section>
            <h3 className="tm-heading mb-1.5">{t('issues.cleanup.variants')}</h3>
            {group.variants.map(({ value, count }) => {
              const stays = value === to
              const changes = !stays && !left.has(value)
              return (
                <label
                  key={value}
                  className={cn(
                    '-mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px]',
                    !stays && 'cursor-pointer hover:bg-foreground/[0.04]'
                  )}
                >
                  <input
                    type="checkbox"
                    checked={!left.has(value) || stays}
                    disabled={stays}
                    onChange={() => {
                      const next = new Set(left)
                      if (!next.delete(value)) next.add(value)
                      setLeft(next)
                    }}
                    className="h-4 w-4 shrink-0 accent-primary"
                  />
                  <span className={cn('min-w-0 truncate', changes && 'line-through decoration-primary/70', !changes && !stays && 'opacity-60')}>
                    {value}
                  </span>
                  {maybeTypo(value) && <Badge tone="time">{t('issues.cleanup.typoMark')}</Badge>}
                  {stays && <Badge tone="brand">{t('issues.cleanup.keeps')}</Badge>}
                  <span className="ml-auto shrink-0 pl-2 text-xs tabular-nums text-muted-foreground">
                    {changes || stays ? t('issues.cleanup.fields', { count }) : t('issues.cleanup.leftAlone')}
                  </span>
                </label>
              )
            })}
          </section>
          <section>
            <h3 className="tm-heading mb-1.5">{t('issues.cleanup.target')}</h3>
            <div className="-mx-2">
              <TargetPicker
                options={group.variants.map((v) => v.value)}
                dictionaryForm={group.conceptLabel}
                value={target}
                onChange={setTarget}
              />
            </div>
          </section>
        </div>

        <UnifyPreview
          kind={kind}
          from={from}
          to={to}
          hint={t(to ? 'issues.cleanup.nothingSelected' : 'issues.cleanup.needTarget')}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            className="-ml-2 mr-auto px-2 text-muted-foreground"
            disabled={busy}
            title={t('issues.cleanup.notSameHint')}
            onClick={onHide}
          >
            {t('issues.cleanup.notSame')}
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            title={t('issues.cleanup.skipHint')}
            onClick={onSkip}
            data-testid="cleanup-skip"
          >
            {t('issues.cleanup.skip')}
          </Button>
          <Button
            busy={busy}
            disabled={!to || !from.length}
            onClick={() =>
              onMerge(
                from.map((v) => v.value),
                to
              )
            }
          >
            <Check />
            {t('issues.cleanup.apply', { count: fields })}
          </Button>
        </div>
      </div>
    </Card>
  )
}
