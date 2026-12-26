import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bookmark, Filter, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { isComplete, OPERATORS } from '@shared/queryRules'
import type { Person, PersonQuery, QueryField, QueryRule, SavedQuery } from '@shared/types'
import { toastUndo } from '@/lib/toastUndo'
import { EmptyState } from '@/components/common/EmptyState'
import { Page, PageFill, PageHeader, PageToolbar } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Chip } from '@/components/ui/chip'
import { Segmented } from '@/components/ui/segmented'
import { useShownTree } from '@/hooks/useShownTree'
import { useAppStore } from '@/store/useAppStore'
import { QueryResults } from './QueryResults'
import { RuleRow } from './RuleRow'
import { SaveQuery } from './SaveQuery'

const NEW: PersonQuery = { combinator: 'AND', rules: [{ field: 'surname', operator: 'contains', value: '' }] }

const NEXT_RULE: QueryRule = { field: 'birthYear', operator: 'lt', value: '' }

/** To begin with, for those who do not know what to ask. */
const EXAMPLES: readonly { id: string; rule: QueryRule }[] = [
  { id: 'old', rule: { field: 'birthYear', operator: 'lt', value: '1850' } },
  { id: 'noBirthPlace', rule: { field: 'birthPlace', operator: 'isEmpty', value: '' } },
  { id: 'noDeathYear', rule: { field: 'deathYear', operator: 'isEmpty', value: '' } },
  { id: 'noFsId', rule: { field: 'fsId', operator: 'isEmpty', value: '' } }
]

const FIELDS = Object.keys(OPERATORS) as QueryField[]

/** Finds people by rules of one's own; the list follows the rules as they are written. */
export function QueryView(): JSX.Element {
  const { t } = useTranslation()
  const people = useAppStore((s) => s.people)
  const { ids } = useShownTree()
  const [query, setQuery] = useState(NEW)
  const [results, setResults] = useState<Person[] | null>(null)
  const [saved, setSaved] = useState<SavedQuery[]>([])
  /** The saved query that is shown, until something is changed about it. */
  const [open, setOpen] = useState<SavedQuery | null>(null)

  useEffect(() => void window.api.query.listSaved().then(setSaved), [])

  const askedFor = useAppStore((s) => s.askedQuery)
  useEffect(() => {
    if (!askedFor) return
    setQuery(askedFor)
    setOpen(null)
    useAppStore.setState({ askedQuery: null })
  }, [askedFor])

  const { rules, combinator } = query
  /** Nobody who does without FamilySearch is asked about it. */
  const isLinked = useMemo(() => people.some((p) => p.fsId), [people])
  const isOffered = (field: QueryField): boolean => field !== 'fsId' || isLinked
  const asked = useMemo(() => rules.some(isComplete), [rules])
  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      if (!asked) setResults(null)
      else void window.api.query
          .run(query)
          .then((found) => current && setResults(ids ? found.filter((p) => ids.has(p.id)) : found))
    }, 200)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query, asked, people, ids])

  const change = (part: Partial<PersonQuery>): void => {
    setQuery({ ...query, ...part })
    setOpen(null)
  }
  const changeRule = (i: number, rule: QueryRule): void => change({ rules: rules.map((r, j) => (j === i ? rule : r)) })
  const show = (entry: SavedQuery): void => {
    setQuery(entry.query)
    setOpen(entry)
  }
  const save = async (name: string): Promise<void> => {
    const list = await window.api.query.save(name, query)
    setSaved(list)
    setOpen(list.find((s) => s.name.trim().toLowerCase() === name.toLowerCase()) ?? null)
    toast.success(t('query.savedToast', { name }))
  }
  const remove = async (entry: SavedQuery): Promise<void> => {
    setSaved(await window.api.query.remove(entry.id))
    if (open?.id === entry.id) setOpen(null)
    toastUndo(t('common.deleted', { name: entry.name }), () =>
      void window.api.query.save(entry.name, entry.query).then(setSaved)
    )
  }

  return (
    <Page>
      <PageHeader
        view="query"
        subtitle={results ? t('query.results', { count: results.length }) : t('query.subtitle')}
        actions={<SaveQuery name={open?.name} disabled={!asked} onSave={save} />}
      />
      {saved.length > 0 && (
        <PageToolbar>
          <div className="flex flex-wrap gap-1.5">
            {saved.map((entry) => (
              <Chip
                key={entry.id}
                chosen={open?.id === entry.id}
                onClick={() => show(entry)}
                onRemove={() => void remove(entry)}
                removeLabel={`${t('query.remove')}: ${entry.name}`}
              >
                <Bookmark />
                <span className="max-w-56 truncate">{entry.name}</span>
              </Chip>
            ))}
          </div>
        </PageToolbar>
      )}

      <PageFill>
        <Card className="mb-4 shrink-0 space-y-2 p-4">
          {rules.length > 1 && (
            <div className="flex flex-wrap items-center gap-2.5 pb-1">
              <span className="text-[13px]">{t('query.combinatorHint')}</span>
              <Segmented
                size="sm"
                value={combinator}
                onChange={(how) => change({ combinator: how })}
                options={[
                  { value: 'AND', label: t('query.and') },
                  { value: 'OR', label: t('query.or') }
                ]}
              />
            </div>
          )}
          {rules.map((rule, i) => (
            <RuleRow
              key={i}
              rule={rule}
              fields={FIELDS.filter((field) => isOffered(field) || field === rule.field)}
              onChange={(next) => changeRule(i, next)}
              onRemove={
                rules.length > 1 ? () => change({ rules: rules.filter((_, j) => j !== i) }) : undefined
              }
            />
          ))}
          <Button
            variant="ghost"
            size="sm"
            className="-ml-1 text-primary hover:text-primary"
            onClick={() => change({ rules: [...rules, NEXT_RULE] })}
          >
            <Plus />
            {t('query.addRule')}
          </Button>
        </Card>

        {results?.length ? (
          <QueryResults people={results} />
        ) : results ? (
          <EmptyState icon={Search} title={t('query.noResults')}>
            <Button variant="outline" onClick={() => change(NEW)}>
              {t('query.clear')}
            </Button>
          </EmptyState>
        ) : (
          !asked && (
            <EmptyState icon={Filter} title={t('query.emptyTitle')} note={t('query.emptyNote')}>
              {EXAMPLES.filter(({ rule }) => isOffered(rule.field)).map(({ id, rule }) => (
                <Button key={id} variant="outline" onClick={() => change({ rules: [rule] })}>
                  {t(`query.examples.${id}`)}
                </Button>
              ))}
            </EmptyState>
          )
        )}
      </PageFill>
    </Page>
  )
}
