import { useState } from 'react'
import { BookOpen, CircleHelp, Compass, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NavRow } from '@/components/layout/NavRow'
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog'
import { IconTile } from '@/components/ui/icon-tile'
import { isWeb } from '@/lib/demo'
import { NAV_GROUPS, VIEW_META, type ViewMeta } from '@/lib/viewMeta'
import type { View } from '@/store/useAppStore'

/** What there is help about: the pages, and two things that are not a page. */
export type HelpTopic = View | 'general' | 'person'

const META: Record<HelpTopic, ViewMeta> = {
  ...VIEW_META,
  general: { icon: Compass, labelKey: 'help.general' },
  person: { icon: UserRound, labelKey: 'help.person' }
}

/** In the order of the sidebar, under the same names. */
const GROUPS: readonly { labelKey?: string; topics: readonly HelpTopic[] }[] = [
  { topics: ['general', 'person'] },
  ...NAV_GROUPS.map(({ labelKey, views }) => ({ labelKey, topics: views })),
  { topics: ['plugins', 'settings'] }
]
const TOPICS = GROUPS.flatMap((g) => g.topics)

export function HelpDialog({ about, onClose }: { about: HelpTopic; onClose: () => void }): JSX.Element {
  const { t, i18n } = useTranslation()
  const [topic, setTopic] = useState<HelpTopic>(TOPICS.includes(about) ? about : 'general')
  const { icon, labelKey } = META[topic]
  const notes = t(`help.sections.${topic}.blocks`, { returnObjects: true }) as unknown as { h: string; p: string }[]

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent
        className="flex h-[min(46rem,calc(100dvh-2rem))] max-w-4xl flex-col gap-0 overflow-hidden p-0"
        data-testid="help"
      >
        <DialogHeader icon={CircleHelp} title={t('nav.help')} className="mr-8 px-6 py-4" />
        <div className="flex min-h-0 flex-1 border-t border-border/60">
          <div className="flex w-60 shrink-0 flex-col border-r border-border/60">
            <nav aria-label={t('nav.help')} className="min-h-0 flex-1 overflow-y-auto p-2.5">
              {GROUPS.map(({ labelKey: heading, topics }, i) => (
                <div key={i} className="flex flex-col gap-0.5">
                  {heading ? (
                    <p className="tm-nav-heading truncate">{t(heading)}</p>
                  ) : (
                    i > 0 && <span className="mx-3 my-2 h-px bg-border" />
                  )}
                  {topics.map(
                    (id) =>
                      // There are no plugins in the browser.
                      !(id === 'plugins' && isWeb()) && (
                        <NavRow
                          key={id}
                          icon={META[id].icon}
                          label={t(META[id].labelKey)}
                          collapsed={false}
                          active={id === topic}
                          onClick={() => setTopic(id)}
                        />
                      )
                  )}
                </div>
              ))}
            </nav>
            {!isWeb() && (
              <div className="border-t border-border/60 p-2.5">
                <NavRow
                  icon={BookOpen}
                  label={t('help.openManual')}
                  collapsed={false}
                  onClick={() => void window.api.app.openManual(i18n.language)}
                />
              </div>
            )}
          </div>
          {/* A new topic is read from its beginning. */}
          <article key={topic} className="min-w-0 flex-1 overflow-y-auto px-8 py-6">
            <header className="flex items-center gap-3">
              <IconTile icon={icon} />
              <h2 className="text-xl font-semibold tracking-tight">{t(labelKey)}</h2>
            </header>
            <p className="mt-4 max-w-prose text-[15px] leading-6">{t(`help.sections.${topic}.intro`)}</p>
            <dl className="mt-6 max-w-prose space-y-5">
              {notes.map(({ h, p }) => (
                <div key={h}>
                  <dt className="text-sm font-semibold leading-5">{h}</dt>
                  <dd className="mt-1 text-[13px] leading-5 text-muted-foreground">{p}</dd>
                </div>
              ))}
            </dl>
          </article>
        </div>
      </DialogContent>
    </Dialog>
  )
}
