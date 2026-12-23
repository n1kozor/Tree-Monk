import type { ReactNode } from 'react'
import type { Person } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { cn, fullName, lifeYears } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

export const BOX_WIDTH = 252
export const BOX_HEIGHT = 56

/** Somebody in a drawing made of lines between people. */
export function PersonBox({
  person,
  x,
  y,
  main,
  byMarriage,
  note,
  children
}: {
  person: Person
  x: number
  y: number
  /** One of those the drawing is about. */
  main?: boolean
  /** No relative by blood. */
  byMarriage?: boolean
  /** After the years of life. */
  note?: ReactNode
  /** To the right of the name. */
  children?: ReactNode
}): JSX.Element {
  const selectPerson = useAppStore((s) => s.selectPerson)
  return (
    <div
      style={{ left: x, top: y, width: BOX_WIDTH, height: BOX_HEIGHT }}
      className={cn(
        'absolute flex items-center rounded-xl border bg-card text-card-foreground shadow-sm',
        byMarriage ? 'border-rose-400' : main ? 'border-primary' : 'border-border',
        main && (byMarriage ? 'ring-2 ring-rose-400/25' : 'ring-2 ring-primary/25')
      )}
    >
      <button
        type="button"
        onClick={() => selectPerson(person.id)}
        className="group flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <PersonAvatar personId={person.id} name={fullName(person)} sex={person.sex} className="h-9 w-9 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold leading-[1.125rem] group-hover:text-primary">
            {fullName(person)}
          </span>
          <span className="flex items-center gap-1.5 text-[11px] leading-4 text-muted-foreground">
            <span className="shrink-0 tabular-nums">{lifeYears(person)}</span>
            {note}
          </span>
        </span>
      </button>
      {children}
    </div>
  )
}
