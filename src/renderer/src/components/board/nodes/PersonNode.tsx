import { memo } from 'react'
import type { NodeProps } from '@xyflow/react'
import { Briefcase, User } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ResearchLog } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { OUTCOMES } from '@/components/research/outcomes'
import { Badge } from '@/components/ui/badge'
import { TONES } from '@/components/ui/icon-tile'
import { cn, fullName, yearOf } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useBoardStore, type BoardNodeData } from '../useBoardStore'
import { BoardCard, CardInput, useCork, useEditing } from './BoardCard'

const NONE: ResearchLog[] = []

/** "1903 · Budapest": the first part of the place is enough to tell people apart. */
const vital = (date?: string | null, place?: string | null): string =>
  [yearOf(date ?? null), place?.split(',')[0].trim()].filter(Boolean).join(' · ')

/** Somebody from the tree, or somebody whose name is not known yet. */
function PersonNodeImpl(node: NodeProps): JSX.Element {
  const { t } = useTranslation()
  const data = node.data as BoardNodeData
  const cork = useCork()
  const save = useBoardStore((s) => s.saveNodeData)
  const selectPerson = useAppStore((s) => s.selectPerson)
  const person = useAppStore((s) => (data.refId ? s.peopleById.get(data.refId) : undefined))
  const logs = useAppStore((s) => (data.refId && s.researchByPerson.get(data.refId)) || NONE)
  const [editing, setEditing] = useEditing(node.id)

  const name = person ? fullName(person) : data.label || t('board.newPerson')
  const born = vital(person?.birthDate, person?.birthPlace)
  const died = vital(person?.deathDate, person?.deathPlace)
  const occupation = person?.occupation?.trim()

  return (
    <BoardCard
      node={node}
      width={data.width ?? 232}
      title={person && t('board.openHint')}
      onOpen={() => (person ? selectPerson(person.id) : setEditing(true))}
    >
      <div className="flex items-start gap-3 px-3 py-2.5">
        {person ? (
          <PersonAvatar
            personId={person.id}
            name={name}
            sex={person.sex}
            className={cn('h-12 w-12 text-sm', cork && 'rounded-sm ring-1 ring-black/15')}
          />
        ) : (
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-foreground/10 text-muted-foreground">
            <User className="h-5 w-5" />
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-0.5 text-[11px] leading-snug text-muted-foreground">
          {editing ? (
            <CardInput
              autoFocus
              defaultValue={data.label ?? ''}
              placeholder={t('board.newPerson')}
              onBlur={(e) => {
                save(node.id, { label: e.target.value.trim() })
                setEditing(false)
              }}
            />
          ) : (
            <p className="text-sm font-semibold leading-tight text-foreground [overflow-wrap:anywhere]">{name}</p>
          )}
          {!person && <Badge tone="danger">{t('board.unverified')}</Badge>}
          {born && (
            <p className="truncate" title={person?.birthPlace ?? undefined}>
              * {born}
            </p>
          )}
          {(died || person?.deceased) && (
            <p className="truncate" title={person?.deathPlace ?? undefined}>
              † {died || '?'}
            </p>
          )}
          {occupation && (
            <p className="flex items-center gap-1" title={occupation}>
              <Briefcase className="h-3 w-3 shrink-0" />
              <span className="truncate">{occupation}</span>
            </p>
          )}
        </div>
      </div>

      {data.content && (
        <p
          data-testid="board-person-context"
          className="whitespace-pre-wrap border-t border-border px-3 py-2 text-xs leading-relaxed [overflow-wrap:anywhere]"
        >
          {data.content}
        </p>
      )}

      {logs.length > 0 && (
        <div className="space-y-0.5 border-t border-border px-3 py-1.5 text-[11px]">
          <p className="font-medium text-muted-foreground">
            {t('person.research')} ({logs.length})
          </p>
          {logs.slice(0, 3).map((log) => {
            const { icon: Icon, tone } = OUTCOMES[log.result]
            return (
              <p key={log.id} className="flex items-center gap-1.5">
                <Icon className={cn('h-3 w-3 shrink-0', TONES[tone], 'bg-transparent')} />
                <span className="truncate">{log.title || log.sourceDesc || '—'}</span>
              </p>
            )
          })}
          {logs.length > 3 && <p className="text-muted-foreground">+{logs.length - 3}</p>}
        </div>
      )}
    </BoardCard>
  )
}

export const PersonNode = memo(PersonNodeImpl)
