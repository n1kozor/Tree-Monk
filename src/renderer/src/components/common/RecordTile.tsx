import type { ReactNode } from 'react'
import type { Person } from '@shared/types'
import { AvatarStack } from '@/components/common/AvatarStack'
import { fullName } from '@/lib/utils'

/** One extreme of the tree: what it is, how much, and who holds it. */
export function RecordTile({
  label,
  value,
  people,
  others,
  onClick
}: {
  label: string
  value: ReactNode
  /** One person, or a couple. */
  people: readonly Person[]
  /** "and 3 more", where several share it. */
  others?: ReactNode
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <AvatarStack people={people} />
      <span className="min-w-0">
        <span className="block truncate text-xs text-muted-foreground">{label}</span>
        <span className="block truncate text-sm font-semibold leading-5">{value}</span>
        <span className="block truncate text-xs">
          {people.map(fullName).join(' & ')}
          {others && <span className="text-muted-foreground"> {others}</span>}
        </span>
      </span>
    </button>
  )
}
