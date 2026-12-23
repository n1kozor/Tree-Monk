import { MessagesSquare } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Collaboration } from '@shared/types'
import { SectionCard } from '@/components/ui/card'
import { usePersonData } from '@/hooks/usePersonData'

/** What was discussed about somebody at FamilySearch; can only be read here. */
export function PersonCollaborations({ personId }: { personId: string }): JSX.Element | null {
  const { t, i18n } = useTranslation()
  const talks = usePersonData<Collaboration[]>(
    async () => (await window.api.collaborations?.listForPerson(personId)) ?? [],
    [],
    personId
  )
  if (!talks.length) return null
  return (
    <SectionCard
      icon={MessagesSquare}
      title={t('collaboration.title')}
      bodyClassName="divide-y divide-border/60 text-[13px] leading-6"
    >
      {talks.map(({ id, title, body, createdAt }) => (
        <article key={id} className="py-3 first:pt-0 last:pb-0">
          <header className="flex items-baseline justify-between gap-3">
            <h3 className="font-semibold">{title}</h3>
            {createdAt && (
              <time className="shrink-0 text-xs text-muted-foreground">
                {new Date(createdAt).toLocaleDateString(i18n.language, { dateStyle: 'medium' })}
              </time>
            )}
          </header>
          <p className="whitespace-pre-wrap">{body}</p>
        </article>
      ))}
    </SectionCard>
  )
}
