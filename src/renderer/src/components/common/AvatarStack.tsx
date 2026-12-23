import type { Person } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { cn, fullName } from '@/lib/utils'

/** One face, or the two of a couple, half over each other. */
export function AvatarStack({ people, size = 'h-10 w-10' }: { people: readonly Person[]; size?: string }): JSX.Element {
  return (
    <span className="flex shrink-0 items-center">
      {people.slice(0, 2).map((p, i) => (
        <PersonAvatar
          key={p.id}
          personId={p.id}
          name={fullName(p)}
          sex={p.sex}
          className={cn(size, 'text-xs', i > 0 && '-ml-3 ring-2 ring-card')}
        />
      ))}
    </span>
  )
}
