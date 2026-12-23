import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, UserPlus } from 'lucide-react'
import { CHIP, ChipFace, PersonChip } from '@/components/common/PersonChip'
import { PersonPopover } from '@/components/common/PersonField'
import { Button } from '@/components/ui/button'
import { useRelatives } from '@/hooks/useRelatives'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

/** Several people something belongs to. */
export function PeopleField({
  value,
  onChange,
  near,
  exclude
}: {
  value: readonly string[]
  onChange: (ids: string[]) => void
  /** Whose closest relatives are offered; they are the likeliest. */
  near?: string
  /** Somebody who does not come into question. */
  exclude?: string
}): JSX.Element {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const relativesOf = useRelatives()
  const taken = useMemo(() => new Set(exclude ? [...value, exclude] : value), [value, exclude])
  const chosen = value.flatMap((id) => peopleById.get(id) ?? [])
  const groups = useMemo(() => {
    if (!near) return []
    const { spouses, parents, children } = relativesOf(near)
    return [
      { title: t('attach.spouse'), people: spouses },
      { title: t('attach.parents'), people: parents },
      { title: t('attach.children'), people: children }
    ]
  }, [near, relativesOf, t])

  const add = (id: string): void => onChange([...value, id])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {chosen.map((person) => (
          <PersonChip
            key={person.id}
            person={person}
            onRemove={() => onChange(value.filter((id) => id !== person.id))}
          />
        ))}
        <PersonPopover onPick={add} excludeIds={taken}>
          <Button type="button" variant="outline">
            <UserPlus />
            {t('attach.add')}
          </Button>
        </PersonPopover>
      </div>
      {groups.map(({ title, people }) => {
        const free = people.filter((p) => !taken.has(p.id))
        return (
          free.length > 0 && (
            <section key={title} className="space-y-1.5">
              <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
              <div className="flex flex-wrap gap-1.5">
                {free.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => add(person.id)}
                    className={cn(
                      CHIP,
                      'border-dashed border-border pr-2.5 transition-colors hover:border-primary/50 hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                    )}
                  >
                    <ChipFace person={person} />
                    <Plus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            </section>
          )
        )
      })}
    </div>
  )
}
