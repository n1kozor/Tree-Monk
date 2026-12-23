import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Heart, Users } from 'lucide-react'
import type { Person } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { BOX_HEIGHT, BOX_WIDTH, PersonBox } from '@/components/common/PersonBox'
import { PanZoom } from '@/components/tree/PanZoom'
import { ListRow } from '@/components/ui/list-row'
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useRelatives } from '@/hooks/useRelatives'
import { elbow, uprightElbow } from '@/lib/elbow'
import { standings, type Chain } from '@/lib/relationshipPath'
import { fullName, lifeYears } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

/** Room for the word on the line between spouses. */
const COLUMN = BOX_WIDTH + 124
const ROW = BOX_HEIGHT + 44

/** The line between two people, drawn as the piece of the family tree it is. A light
 *  runs along it; where it leaves the blood line, by a marriage, it is dashed. */
export function PathDrawing({ chain }: { chain: Chain }): JSX.Element {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const relativesOf = useRelatives()
  const { ids, relations } = chain
  /** The family of each of them, as far as it is not in the drawing. */
  const families = useMemo(
    () =>
      ids.map((id) => {
        const { spouses, parents, children } = relativesOf(id)
        const [a, b, c] = [spouses, parents, children].map((people) => people.filter((p) => !ids.includes(p.id)))
        return { spouses: a, parents: b, children: c }
      }),
    [ids, relativesOf]
  )

  const places = standings(relations).map(({ column, row }) => ({ x: column * COLUMN, y: row * ROW }))
  const lines = relations.map((relation, i) => {
    const [a, b] = [places[i], places[i + 1]]
    if (relation === 'spouse') {
      const y = a.y + BOX_HEIGHT / 2
      return { relation, d: elbow(a.x + BOX_WIDTH, y, b.x, y), x: (a.x + BOX_WIDTH + b.x) / 2, y }
    }
    const [from, to] = relation === 'parent' ? [a.y, b.y + BOX_HEIGHT] : [a.y + BOX_HEIGHT, b.y]
    return { relation, d: uprightElbow(a.x + BOX_WIDTH / 2, from, b.x + BOX_WIDTH / 2, to), x: 0, y: 0 }
  })
  const marriage = relations.indexOf('spouse')
  const width = Math.max(...places.map((p) => p.x)) + BOX_WIDTH
  const height = Math.max(...places.map((p) => p.y)) + BOX_HEIGHT

  return (
    <PanZoom fitKey={ids.join()} contentWidth={width} contentHeight={height} inset={{ top: 36, bottom: 36 }}>
      <div className="relative" style={{ width, height }}>
        <svg className="absolute inset-0 overflow-visible" width={width} height={height} fill="none" strokeWidth={3}>
          {lines.map(({ relation, d }, i) =>
            relation === 'spouse' ? (
              <path key={i} d={d} className="stroke-rose-400" strokeDasharray="6 5" />
            ) : (
              <g key={i} className="stroke-primary">
                <path d={d} strokeOpacity={0.25} />
                <path d={d} className="rel-flow" />
              </g>
            )
          )}
        </svg>
        {lines.map(
          ({ relation, x, y }, i) =>
            relation === 'spouse' && (
              <span
                key={i}
                style={{ left: x, top: y }}
                className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-md border border-rose-400/60 bg-card px-2 py-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-300"
              >
                {t('kinship.byMarriage')}
              </span>
            )
        )}
        {ids.map((id, i) => {
          const person = peopleById.get(id)
          if (!person) return null
          const { spouses, parents, children } = families[i]
          return (
            <PersonBox
              key={id}
              person={person}
              {...places[i]}
              main={i === 0 || i === ids.length - 1}
              byMarriage={marriage >= 0 && i > marriage}
              note={
                spouses.length > 0 && (
                  <>
                    <Heart className="h-3 w-3 shrink-0 text-pink-500" />
                    <span className="truncate">{spouses.map(fullName).join(', ')}</span>
                  </>
                )
              }
            >
              <Relatives
                groups={[
                  { title: t('person.spouses'), people: spouses },
                  { title: t('person.parents'), people: parents },
                  { title: t('person.children'), people: children }
                ]}
              />
            </PersonBox>
          )
        })}
      </div>
    </PanZoom>
  )
}

/** Opens the list of the relatives who are not in the drawing. */
function Relatives({ groups }: { groups: { title: string; people: Person[] }[] }): JSX.Element | null {
  const { t } = useTranslation()
  const selectPerson = useAppStore((s) => s.selectPerson)
  const count = groups.reduce((sum, g) => sum + g.people.length, 0)
  const own = (e: React.SyntheticEvent): void => e.stopPropagation()
  if (!count) return null
  return (
    <Popover>
      <PopoverTrigger
        title={t('kinship.family', { count })}
        aria-label={t('kinship.family', { count })}
        className="mr-1.5 flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Users className="h-3 w-3" />
        {count}
      </PopoverTrigger>
      {/* What happens in the list must not move the drawing. */}
      <PopoverContent align="end" className="max-h-80 w-72 p-1.5" onWheel={own} onPointerDown={own} onDoubleClick={own}>
        {groups.map(
          ({ title, people }) =>
            people.length > 0 && (
              <section key={title}>
                <h3 className="px-3 pb-1 pt-2 text-xs font-medium text-muted-foreground">{title}</h3>
                {people.map((person) => (
                  <PopoverClose key={person.id} asChild>
                    <ListRow onClick={() => selectPerson(person.id)} className="gap-2.5 py-1.5">
                      <PersonAvatar
                        personId={person.id}
                        name={fullName(person)}
                        sex={person.sex}
                        className="h-7 w-7 shrink-0"
                      />
                      <span className="min-w-0 flex-1 truncate">{fullName(person)}</span>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{lifeYears(person)}</span>
                    </ListRow>
                  </PopoverClose>
                ))}
              </section>
            )
        )}
      </PopoverContent>
    </Popover>
  )
}
