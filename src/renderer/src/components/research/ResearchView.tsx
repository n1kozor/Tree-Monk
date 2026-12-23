import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardList, Landmark, Plus, Search } from 'lucide-react'
import type { ResearchLog, ResearchResult } from '@shared/types'
import { EmptyState } from '@/components/common/EmptyState'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { CardColumns, Page, PageBody, PageHeader, PageToolbar, SearchField } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { Card, CardBody, SectionCard } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import { ListRow } from '@/components/ui/list-row'
import { Segmented } from '@/components/ui/segmented'
import { norm } from '@/lib/nameMatch'
import { sortPeople } from '@/lib/peopleFilter'
import { fullName, lifeYears } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { OUTCOME_KINDS } from './outcomes'
import { ResearchDialog } from './ResearchDialog'
import { ResearchRow } from './ResearchRow'

type Shown = ResearchResult | 'all'

/** All searches of the whole tree, by who they were about. */
export function ResearchView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const logs = useAppStore((s) => s.researchLogs)
  const peopleById = useAppStore((s) => s.peopleById)
  const selectPerson = useAppStore((s) => s.selectPerson)
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState<Shown>('all')
  const [editing, setEditing] = useState<ResearchLog | 'new' | null>(null)

  const found = useMemo(() => {
    const wanted = norm(query)
    return logs.filter((log) => {
      const person = log.personId ? peopleById.get(log.personId) : undefined
      const text = [log.title, log.repository, log.sourceDesc, log.dateRange, log.detail, person && fullName(person)]
      return norm(text.filter(Boolean).join(' ')).includes(wanted)
    })
  }, [logs, query, peopleById])

  // The latest first within each group, as they come from the database.
  const { people, general } = useMemo(() => {
    const byPerson = new Map<string, ResearchLog[]>()
    const general: ResearchLog[] = []
    for (const log of found) {
      if (shown !== 'all' && log.result !== shown) continue
      const list = log.personId && peopleById.has(log.personId) ? byPerson.get(log.personId) : general
      if (list) list.push(log)
      else byPerson.set(log.personId!, [log])
    }
    const everybody = [...byPerson.keys()].map((id) => peopleById.get(id)!)
    return {
      people: sortPeople(everybody, 'name', i18n.language).map((person) => ({ person, logs: byPerson.get(person.id)! })),
      general
    }
  }, [found, shown, peopleById, i18n.language])

  const add = (
    <Button onClick={() => setEditing('new')}>
      <Plus />
      {t('research.add')}
    </Button>
  )
  const row = (log: ResearchLog): JSX.Element => (
    <ResearchRow key={log.id} log={log} onOpen={() => setEditing(log)} />
  )

  return (
    <Page>
      <PageHeader
        view="research"
        subtitle={logs.length ? t('researchView.count', { count: logs.length }) : t('researchView.subtitle')}
        actions={add}
      />
      <PageToolbar className="flex flex-wrap items-center gap-2.5 space-y-0">
        <SearchField value={query} onChange={setQuery} className="min-w-44 max-w-xs flex-1" />
        <Segmented
          value={shown}
          onChange={setShown}
          options={(['all', ...OUTCOME_KINDS] as const).map((value) => ({
            value,
            label: t(value === 'all' ? 'researchView.all' : `research.${value}`),
            count: value === 'all' ? found.length : found.filter((log) => log.result === value).length
          }))}
        />
      </PageToolbar>

      {people.length || general.length ? (
        <PageBody>
          <CardColumns>
            {people.map(({ person, logs: list }) => (
              <Card key={person.id}>
                <header className="px-2 pb-1 pt-2">
                  <ListRow onClick={() => selectPerson(person.id)}>
                    <PersonAvatar
                      personId={person.id}
                      name={fullName(person)}
                      sex={person.sex}
                      className="h-8 w-8 shrink-0"
                    />
                    <h2 className="min-w-0 truncate text-sm font-semibold">{fullName(person)}</h2>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{lifeYears(person)}</span>
                  </ListRow>
                </header>
                <CardBody className="px-2 pb-2">{list.map(row)}</CardBody>
              </Card>
            ))}
            {general.length > 0 && (
              <SectionCard
                key="general"
                icon={Landmark}
                tone="quiet"
                title={t('researchView.general')}
                bodyClassName="px-2 pb-2"
              >
                {general.map(row)}
              </SectionCard>
            )}
          </CardColumns>
        </PageBody>
      ) : logs.length ? (
        <EmptyState icon={Search} title={t('researchView.noMatch')}>
          <Button
            variant="outline"
            onClick={() => {
              setQuery('')
              setShown('all')
            }}
          >
            {t('people.clear')}
          </Button>
        </EmptyState>
      ) : (
        <EmptyState icon={ClipboardList} title={t('researchView.emptyTitle')} note={t('research.empty')}>
          {add}
        </EmptyState>
      )}

      <FadeOut>
        {editing && <ResearchDialog log={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      </FadeOut>
    </Page>
  )
}
