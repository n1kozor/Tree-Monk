import { useTranslation } from 'react-i18next'
import type { ResearchLog } from '@shared/types'
import { Badge } from '@/components/ui/badge'
import { ListRow } from '@/components/ui/list-row'
import { useDateFormat } from '@/hooks/useDateFormat'
import { OUTCOMES } from './outcomes'

/** What was searched, where, and what came of it; a click opens it. */
export function ResearchRow({ log, onOpen }: { log: ResearchLog; onOpen: () => void }): JSX.Element {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  // What there is no title for is called after the records that were searched.
  const [title, searched] = log.title ? [log.title, log.sourceDesc] : [log.sourceDesc || '—', null]
  const where = [log.repository, searched, log.dateRange].filter(Boolean).join(' · ')
  return (
    <ListRow onClick={onOpen} className="items-start">
      <span className="min-w-0 flex-1 leading-5">
        <span className="block font-medium">{title}</span>
        {where && <span className="block text-muted-foreground">{where}</span>}
        {log.detail && <span className="line-clamp-4 whitespace-pre-wrap pt-0.5">{log.detail}</span>}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1">
        <Badge {...OUTCOMES[log.result]}>{t(`research.${log.result}`)}</Badge>
        <span className="text-xs tabular-nums text-muted-foreground">{formatDate(log.date)}</span>
      </span>
    </ListRow>
  )
}
