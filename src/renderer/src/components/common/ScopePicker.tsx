import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronsDown, ChevronsUp, Globe, Network } from 'lucide-react'
import { Check } from '@/components/ui/check'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { SwitchRow } from '@/components/ui/switch'
import { useShownTree } from '@/hooks/useShownTree'
import { scopePeople, type DashboardScope } from '@/lib/dashboardScope'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

const SCOPES: readonly { id: DashboardScope; icon: JSX.Element }[] = [
  { id: 'all', icon: <Globe className="h-3.5 w-3.5" /> },
  { id: 'blood', icon: <Network className="h-3.5 w-3.5" /> },
  { id: 'ancestors', icon: <ChevronsUp className="h-3.5 w-3.5" /> },
  { id: 'descendants', icon: <ChevronsDown className="h-3.5 w-3.5" /> }
]

/** The person every scope is measured from: the tree's root, else the starting person.
 *  In a part of the tree it is somebody who belongs to that part. */
export function useScopeRootId(): string | undefined {
  const rootId = useAppStore((s) => s.treeRootId ?? s.defaultRootId ?? undefined)
  const { part, ids } = useShownTree()
  return part && !(rootId && ids?.has(rootId)) ? part.rootId : rootId
}

/**
 * Resolve a scope to the people it covers, around the tree's starting person or
 * around `rootId`. Nobody from outside the part of the tree that is open is in it.
 *
 * `spouses` has no default on purpose: whether the married-in count is a choice
 * the page must show, and a silent "yes" once made the bloodline a third too big.
 */
export function useScopedPeople(
  scope: DashboardScope,
  spouses: boolean,
  rootId?: string
): ReturnType<typeof scopePeople> {
  const { people, families, part } = useShownTree()
  const treeRootId = useScopeRootId()
  const from = rootId ?? treeRootId
  return useMemo(() => {
    const scoped = scopePeople(people, families, { scope, rootId: from, includeSpouses: spouses })
    return part ? { ...scoped, isAll: false } : scoped
  }, [people, families, part, scope, from, spouses])
}

/**
 * The four circles around the starting person, and whether the spouses who
 * married into them count too.
 *
 * Every page that filters by scope uses THIS control, so a circle means the same
 * people everywhere. Without a starting person only "all" can be chosen — better
 * than returning the whole tree under a filtered-looking label. The spouse choice
 * shows only where it changes something: "all" already has everyone in it.
 */
export function ScopePicker({
  value,
  onChange,
  spouses,
  onSpousesChange,
  hasRoot,
  disabled,
  narrow = false,
  className
}: {
  value: DashboardScope
  onChange: (s: DashboardScope) => void
  spouses: boolean
  onSpousesChange: (v: boolean) => void
  /** For pages with their own starting person; defaults to the tree's. */
  hasRoot?: boolean
  disabled?: boolean
  /** In a side panel: a list and a switch, one under the other. */
  narrow?: boolean
  className?: string
}): JSX.Element {
  const { t } = useTranslation()
  const treeRoot = useScopeRootId()
  const rooted = hasRoot ?? !!treeRoot
  const asksSpouses = value !== 'all' && rooted

  if (narrow)
    return (
      <div className={cn('space-y-3', className)}>
        <Select
          className="w-full"
          label={t('gedcom.exportScope')}
          value={value}
          onChange={onChange}
          disabled={disabled || !rooted}
          options={SCOPES.map(({ id }) => ({ value: id, label: t(`dashboard.scope.${id}`) }))}
          data-testid="scope"
        />
        {!rooted && <p className="text-xs leading-4 text-muted-foreground">{t('dashboard.scopeNeedsRoot')}</p>}
        {asksSpouses && (
          <SwitchRow
            label={t('dashboard.includeSpouses')}
            checked={spouses}
            disabled={disabled}
            onChange={onSpousesChange}
            data-testid="scope-spouses"
          />
        )}
      </div>
    )

  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1.5', className)}>
      <Segmented
        value={value}
        onChange={onChange}
        options={SCOPES.map(({ id, icon }) => ({
          value: id,
          label: t(`dashboard.scope.${id}`),
          icon,
          disabled: disabled || (id !== 'all' && !rooted),
          title: id !== 'all' && !rooted ? t('dashboard.scopeNeedsRoot') : undefined,
          testId: `scope-${id}`
        }))}
      />
      {asksSpouses && (
        <span title={t('dashboard.includeSpousesHint')}>
          <Check
            label={t('dashboard.includeSpouses')}
            checked={spouses}
            disabled={disabled}
            onChange={onSpousesChange}
            data-testid="scope-spouses"
          />
        </span>
      )}
    </div>
  )
}
