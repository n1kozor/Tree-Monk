import { useTranslation } from 'react-i18next'
import { EyeOff, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useAppStore } from '@/store/useAppStore'
import type { HiddenIssues } from '@shared/types'
import { Empty, KIND_ICON } from './issuesShared'

/** Everything hidden from the scans, restorable one by one. */
export function HiddenPanel({
  hidden,
  onRestore
}: {
  hidden: HiddenIssues | null
  onRestore: (kind: 'anomaly' | 'nameGroup' | 'merge', key: string) => void
}): JSX.Element {
  const { t } = useTranslation()
  const selectPerson = useAppStore((s) => s.selectPerson)

  if (!hidden || hidden.anomalies.length + hidden.nameGroups.length + hidden.merges.length === 0)
    return <Empty icon={<EyeOff className="h-10 w-10 text-muted-foreground/50" />} text={t('issues.hiddenEmpty')} />

  const restoreBtn = (kind: 'anomaly' | 'nameGroup' | 'merge', key: string): JSX.Element => (
    <Button size="sm" variant="outline" className="ml-auto h-6 gap-1 text-[11px]" onClick={() => onRestore(kind, key)}>
      <RotateCcw className="h-3 w-3" /> {t('issues.restore')}
    </Button>
  )
  const people = (list: { id: string; name: string }[]): JSX.Element => (
    <span className="flex flex-wrap gap-1">
      {list.map((pp) => (
        <button
          key={pp.id}
          onClick={() => selectPerson(pp.id)}
          className="rounded-lg border border-border/40 px-1.5 py-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          {pp.name}
        </button>
      ))}
    </span>
  )
  const heading = (label: string, n: number): JSX.Element => (
    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
      {label} ({n})
    </p>
  )

  return (
    <ScrollArea className="h-full">
      <div className="space-y-4 p-4 text-xs">
        {hidden.anomalies.length > 0 && (
          <section className="space-y-1.5">
            {heading(t('issues.hiddenAnomalies'), hidden.anomalies.length)}
            {hidden.anomalies.map((h) => (
              <div key={h.key} className="flex flex-wrap items-center gap-2 rounded-xl border border-border/40 bg-secondary/40 p-2">
                <span className="font-medium">{t(`issues.rules.${h.rule}`, { defaultValue: h.rule })}</span>
                {people(h.people)}
                {restoreBtn('anomaly', h.key)}
              </div>
            ))}
          </section>
        )}
        {hidden.nameGroups.length > 0 && (
          <section className="space-y-1.5">
            {heading(t('issues.hiddenValueGroups'), hidden.nameGroups.length)}
            {hidden.nameGroups.map((h) => {
              const Icon = KIND_ICON[h.kind]
              return (
                <div key={h.key} className="flex flex-wrap items-center gap-2 rounded-xl border border-border/40 bg-secondary/40 p-2">
                  <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-muted-foreground">{t(`issues.kind.${h.kind}`)}:</span>
                  <span className="font-medium">{h.variants.join(' · ')}</span>
                  {restoreBtn('nameGroup', h.key)}
                </div>
              )
            })}
          </section>
        )}
        {hidden.merges.length > 0 && (
          <section className="space-y-1.5">
            {heading(t('issues.hiddenMerges'), hidden.merges.length)}
            {hidden.merges.map((h) => (
              <div key={h.key} className="flex flex-wrap items-center gap-2 rounded-xl border border-border/40 bg-secondary/40 p-2">
                {people(h.people)}
                {restoreBtn('merge', h.key)}
              </div>
            ))}
          </section>
        )}
      </div>
    </ScrollArea>
  )
}
