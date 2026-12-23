import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import type { Person, SanityIssue } from '@shared/types'
import { eventTypeName } from '@/lib/eventType'
import { fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

const nameOf = (people: ReadonlyMap<string, Person>, id: string): string => {
  const person = people.get(id)
  return person ? fullName(person) : '—'
}

/** What an issue says, as plain text. */
export const issueText = (t: TFunction, people: ReadonlyMap<string, Person>, issue: SanityIssue): string =>
  issue.detail
    .map((part) =>
      typeof part === 'string' ? part : 'event' in part ? eventTypeName(t, part.event) : nameOf(people, part.person)
    )
    .join('')

/** What an issue says; its names open their person. */
export function IssueText({ issue }: { issue: SanityIssue }): JSX.Element {
  const { t } = useTranslation()
  const people = useAppStore((s) => s.peopleById)
  const selectPerson = useAppStore((s) => s.selectPerson)
  return (
    <span className="whitespace-pre-wrap tabular-nums text-muted-foreground">
      {issue.detail.map((part, i) =>
        typeof part === 'string' ? (
          part
        ) : 'event' in part ? (
          eventTypeName(t, part.event)
        ) : (
          <button
            key={i}
            type="button"
            onClick={() => selectPerson(part.person)}
            className="rounded font-medium text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {nameOf(people, part.person)}
          </button>
        )
      )}
    </span>
  )
}
