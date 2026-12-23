import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pencil, Search, Wand2 } from 'lucide-react'
import { religionConceptOf, religionLabel } from '@shared/religionConcepts'
import type { ValueCount, ValueKind } from '@shared/types'
import { EmptyState } from '@/components/common/EmptyState'
import { PageFill, SearchField } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { FadeOut } from '@/components/ui/dialog'
import { TableCard, Td, Th } from '@/components/ui/table'
import { useGrowingLimit } from '@/hooks/useGrowingLimit'
import { norm } from '@/lib/nameMatch'
import { cn, formatNumber } from '@/lib/utils'
import { useIssues } from '@/store/useIssues'
import { UnifyDialog } from './UnifyDialog'

/** Every value of a kind and how often it occurs; ticked ones can be unified. */
export function AllValues({ kind }: { kind: ValueKind }): JSX.Element {
  const { t, i18n } = useTranslation()
  const spellings = useIssues((s) => s.spellings)
  const [values, setValues] = useState<ValueCount[] | null>(null)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<{ by: 'count' | 'value'; up: boolean }>({ by: 'count', up: false })
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const [dialog, setDialog] = useState<ValueCount[] | null>(null)

  const load = (): Promise<void> =>
    window.api.values
      .list(kind)
      .then(setValues)
      .catch(() => setValues([]))
  // `spellings` is counted again whenever the tree has changed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void load(), [kind, spellings])

  const found = useMemo(() => {
    const words = norm(query)
    const direction = sort.up ? 1 : -1
    const byValue = new Intl.Collator(i18n.language, { numeric: true }).compare
    return (values ?? [])
      .filter((v) => !words || norm(v.value).includes(words))
      .sort((a, b) => (sort.by === 'count' && direction * (a.count - b.count)) || (sort.by === 'value' ? direction : 1) * byValue(a.value, b.value))
  }, [values, query, sort, i18n.language])
  const { limit, sentinelRef, scrollerRef } = useGrowingLimit(found.length, `${query}|${sort.by}|${sort.up}`, 200)

  const selection = (values ?? []).filter((v) => ticked.has(v.value))
  const toggle = (value: string): void => {
    const next = new Set(ticked)
    if (!next.delete(value)) next.add(value)
    setTicked(next)
  }
  const head = (by: 'count' | 'value'): Pick<Parameters<typeof Th>[0], 'sorted' | 'onSort'> => ({
    sorted: sort.by === by && (sort.up ? 'up' : 'down'),
    onSort: () => setSort({ by, up: sort.by === by ? !sort.up : by === 'value' })
  })

  if (!values) return <PageFill />
  if (!values.length) return <EmptyState icon={Search} title={t('issues.cleanup.noValues')} />

  return (
    <PageFill>
      <div className="flex shrink-0 flex-wrap items-center gap-2.5 pb-4">
        <SearchField value={query} onChange={setQuery} placeholder={t('issues.cleanup.searchValues')} />
        {selection.length ? (
          <>
            <span className="ml-auto text-[13px] tabular-nums text-muted-foreground">
              {t('issues.cleanup.selected', { count: selection.length })} ·{' '}
              {t('issues.cleanup.fields', { count: selection.reduce((sum, v) => sum + v.count, 0) })}
            </span>
            <Button variant="outline" onClick={() => setTicked(new Set())}>
              {t('issues.cleanup.clearSelection')}
            </Button>
            <Button onClick={() => setDialog(selection)}>
              {selection.length === 1 ? <Pencil /> : <Wand2 />}
              {t(selection.length === 1 ? 'issues.cleanup.renameOne' : 'issues.cleanup.mergeSelected')}
            </Button>
          </>
        ) : (
          <span className="ml-auto text-[13px] tabular-nums text-muted-foreground">
            {t('issues.cleanup.valuesCount', { count: found.length })}
          </span>
        )}
      </div>

      {found.length ? (
        <TableCard
          scrollerRef={scrollerRef}
          after={limit < found.length && <div ref={sentinelRef} className="h-16" />}
        >
          <thead>
            <tr>
              <Th className="w-0" />
              <Th {...head('value')}>{t(`issues.kind.${kind}`)}</Th>
              <Th className="w-0 text-right" {...head('count')}>
                {t('issues.cleanup.sortCount')}
              </Th>
              <Th className="w-0" />
            </tr>
          </thead>
          <tbody>
            {found.slice(0, limit).map((v) => {
              const concept = kind === 'religion' ? religionConceptOf(v.value) : null
              const known = concept && religionLabel(concept.id, i18n.language)
              const on = ticked.has(v.value)
              return (
                <tr
                  key={v.value}
                  onClick={() => toggle(v.value)}
                  className={cn('group cursor-pointer transition-colors', on ? 'bg-primary/10' : 'hover:bg-accent/50')}
                >
                  <Td className="pr-0">
                    <input
                      type="checkbox"
                      checked={on}
                      aria-label={v.value}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggle(v.value)}
                      className="block h-4 w-4 accent-primary"
                    />
                  </Td>
                  <Td className="max-w-0">
                    <span className="block truncate">
                      {v.value}
                      {known && known !== v.value && <span className="text-muted-foreground"> · {known}</span>}
                    </span>
                  </Td>
                  <Td className="text-right tabular-nums">{formatNumber(v.count)}</Td>
                  <Td className="py-0.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      title={t('issues.cleanup.renameOne')}
                      onClick={(e) => {
                        e.stopPropagation()
                        setDialog([v])
                      }}
                      className="w-8 px-0 text-muted-foreground opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
                    >
                      <Pencil />
                    </Button>
                  </Td>
                </tr>
              )
            })}
          </tbody>
        </TableCard>
      ) : (
        <EmptyState icon={Search} title={t('issues.anomalies.noMatch')} />
      )}

      <FadeOut>
        {dialog && (
          <UnifyDialog
            kind={kind}
            values={dialog}
            all={values}
            onClose={() => setDialog(null)}
            onDone={() => {
              setTicked(new Set())
              void load()
            }}
          />
        )}
      </FadeOut>
    </PageFill>
  )
}
