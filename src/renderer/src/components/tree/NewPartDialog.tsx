import { useMemo, useState } from 'react'
import { GitFork } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { PersonField } from '@/components/common/PersonField'
import { RecordDialog } from '@/components/common/RecordDialog'
import { Field } from '@/components/ui/label'
import { Segmented } from '@/components/ui/segmented'
import { SwitchRow } from '@/components/ui/switch'
import { scopePeople } from '@/lib/dashboardScope'
import { formatNumber } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import type { TreePart } from '@shared/treeParts'

const SCOPES: readonly TreePart['scope'][] = ['blood', 'ancestors', 'descendants']

/** Chooses a part of the tree to work in, and opens it. */
export function NewPartDialog({
  personId,
  onClose
}: {
  /** Whom it starts from; left out: whoever the tree starts from. */
  personId?: string
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const people = useAppStore((s) => s.people)
  const families = useAppStore((s) => s.families)
  const treeParts = useAppStore((s) => s.treeParts)
  const setTreeParts = useAppStore((s) => s.setTreeParts)
  const start = useAppStore((s) => s.treeRootId ?? s.defaultRootId)
  const [rootId, setRootId] = useState(personId ?? start)
  const [scope, setScope] = useState<TreePart['scope']>('blood')
  // Without them half of the couples would be torn apart.
  const [spouses, setSpouses] = useState(true)
  const count = useMemo(() => {
    if (!rootId) return 0
    return scopePeople(people, families, { scope, rootId, includeSpouses: spouses }).people.length
  }, [people, families, scope, rootId, spouses])

  const create = async (): Promise<void> => {
    if (!rootId) return
    const same = treeParts.parts.find((p) => p.rootId === rootId && p.scope === scope && p.spouses === spouses)
    const part = same ?? { id: crypto.randomUUID(), rootId, scope, spouses }
    setTreeParts({ parts: same ? treeParts.parts : [...treeParts.parts, part], openId: part.id })
    useAppStore.getState().setView('tree')
  }

  return (
    <RecordDialog
      icon={GitFork}
      title={t('part.newTitle')}
      note={t('part.note')}
      saveLabel={t('part.open')}
      valid={!!rootId}
      onSave={create}
      onClose={onClose}
    >
      <Field label={t('part.from')}>
        <PersonField
          className="w-full max-w-none"
          label={t('part.from')}
          value={rootId}
          onChange={setRootId}
          data-testid="part-root"
        />
      </Field>
      <Field
        label={t('part.who')}
        note={rootId && t('part.count', { count, shown: formatNumber(count), total: formatNumber(people.length) })}
      >
        <Segmented
          fill
          value={scope}
          onChange={setScope}
          options={SCOPES.map((value) => ({ value, label: t(`part.scope.${value}`), testId: `part-${value}` }))}
        />
      </Field>
      <SwitchRow label={t('dashboard.includeSpouses')} checked={spouses} onChange={setSpouses} />
      <p className="text-xs leading-[1.125rem] text-muted-foreground">{t('part.where')}</p>
    </RecordDialog>
  )
}
