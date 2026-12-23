import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardList, X } from 'lucide-react'
import type { ResearchLog } from '@shared/types'
import { toastUndo } from '@/lib/toastUndo'
import { DateInput } from '@/components/common/DateInput'
import { PersonField } from '@/components/common/PersonField'
import { RecordDialog } from '@/components/common/RecordDialog'
import { SuggestInput } from '@/components/common/SuggestInput'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { Segmented } from '@/components/ui/segmented'
import { Textarea } from '@/components/ui/textarea'
import { useDatePlaceholder } from '@/hooks/useDateFormat'
import { isoDay } from '@/lib/todoGroups'
import { useAppStore } from '@/store/useAppStore'
import { normalizeDate } from '@shared/dates'
import { OUTCOME_KINDS, OUTCOMES } from './outcomes'

/** Writes down a search, found or not, or changes it. Mount it anew for each. */
export function ResearchDialog({
  log,
  about,
  onClose
}: {
  /** The one to change; otherwise it is a new one. */
  log?: ResearchLog
  /** Opened on this person's own page: nobody else is asked for. */
  about?: string
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const datePlaceholder = useDatePlaceholder()
  const logs = useAppStore((s) => s.researchLogs)
  const refresh = useAppStore((s) => s.refreshResearch)
  const [personId, setPersonId] = useState(log?.personId ?? about ?? null)
  const [form, setForm] = useState({
    title: log?.title ?? '',
    date: log?.date ?? isoDay(),
    repository: log?.repository ?? '',
    sourceDesc: log?.sourceDesc ?? '',
    dateRange: log?.dateRange ?? '',
    result: log?.result ?? ('negative' as const),
    detail: log?.detail ?? ''
  })
  const change = (part: Partial<typeof form>): void => setForm((f) => ({ ...f, ...part }))

  /** One searches the same archives again and again. */
  const { repositories, sources } = useMemo(() => {
    const written = (of: 'repository' | 'sourceDesc'): string[] => logs.flatMap((l) => l[of]?.trim() || [])
    return { repositories: written('repository'), sources: written('sourceDesc') }
  }, [logs])

  const empty = !form.title.trim() && !form.sourceDesc.trim()
  const save = async (): Promise<void> => {
    const input = { ...form, date: normalizeDate(form.date) || isoDay(), personId }
    await (log ? window.api.research.updateLog(log.id, input) : window.api.research.createLog(input))
    await refresh()
  }
  const remove = async ({ id, createdAt: _, ...content }: ResearchLog): Promise<void> => {
    await window.api.research.removeLog(id)
    await refresh()
    toastUndo(t('research.deleted'), () => window.api.research.createLog(content).then(refresh))
  }

  return (
    <RecordDialog
      icon={ClipboardList}
      title={t(log ? 'research.edit' : 'research.add')}
      wide
      valid={!empty}
      onSave={save}
      onDelete={log && (() => remove(log))}
      onClose={onClose}
    >
      <Field label={t('research.title')}>
        <Input
          autoFocus
          value={form.title}
          onChange={(e) => change({ title: e.target.value })}
          placeholder={t('research.titleHint')}
        />
      </Field>
      {!about && (
        <Field label={t('research.person')}>
          <div className="flex items-center gap-1">
            <PersonField
              value={personId ?? undefined}
              onChange={setPersonId}
              label={t('researchView.general')}
              className="max-w-full"
            />
            {personId && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title={t('researchView.general')}
                onClick={() => setPersonId(null)}
                className="text-muted-foreground"
              >
                <X />
              </Button>
            )}
          </div>
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('research.repository')}>
          <SuggestInput
            from={repositories}
            value={form.repository}
            onValueChange={(repository) => change({ repository })}
          />
        </Field>
        <Field label={t('research.searched')}>
          <SuggestInput
            from={sources}
            value={form.sourceDesc}
            onValueChange={(sourceDesc) => change({ sourceDesc })}
          />
        </Field>
        <Field label={t('research.dateRange')}>
          <Input
            value={form.dateRange}
            onChange={(e) => change({ dateRange: e.target.value })}
            placeholder="1840–1845"
          />
        </Field>
        <Field label={t('research.date')}>
          <DateInput
            value={form.date}
            onValueChange={(date) => change({ date })}
            placeholder={datePlaceholder}
          />
        </Field>
      </div>
      <Field label={t('research.result')}>
        <Segmented
          fill
          aria-label={t('research.result')}
          value={form.result}
          onChange={(result) => change({ result })}
          options={OUTCOME_KINDS.map((value) => {
            const Icon = OUTCOMES[value].icon
            return { value, label: t(`research.${value}`), icon: <Icon className="h-4 w-4" /> }
          })}
        />
      </Field>
      <Field label={t('research.detail')}>
        <Textarea rows={4} value={form.detail} onChange={(e) => change({ detail: e.target.value })} />
      </Field>
    </RecordDialog>
  )
}
