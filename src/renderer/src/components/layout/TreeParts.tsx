import { Check, GitBranch, GitFork, TreePine, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { openPart } from '@/lib/treePart'
import { toastUndo } from '@/lib/toastUndo'
import { fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import type { TreePart } from '@shared/treeParts'

/** What a part of the tree is called: whose it is, and which of their relatives. */
export function usePartName(): (part: Pick<TreePart, 'rootId' | 'scope'>) => string {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  return ({ rootId, scope }) => {
    const root = peopleById.get(rootId)
    return t(`part.name.${scope}`, { name: root ? fullName(root) : '—' })
  }
}

/** The part that is open, if not the whole tree is. */
export const useOpenPart = (): TreePart | null => useAppStore((s) => openPart(s.treeParts, s.peopleById))

/** The parts of the open tree, under its name in the tree picker. */
export function TreePartRows(): JSX.Element | null {
  const { t } = useTranslation()
  const treeParts = useAppStore((s) => s.treeParts)
  const peopleById = useAppStore((s) => s.peopleById)
  const setTreeParts = useAppStore((s) => s.setTreeParts)
  const nameOf = usePartName()
  const open = useOpenPart()
  // Whom one starts from may have been deleted since.
  const parts = treeParts.parts.filter((p) => peopleById.has(p.rootId))
  if (!parts.length) return null

  const row = (id: string | null, icon: JSX.Element, name: string): JSX.Element => (
    <DropdownMenuItem
      key={id}
      onClick={() => setTreeParts({ ...treeParts, openId: id })}
      className="gap-2 pl-7"
      data-testid="tree-part"
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {id === (open?.id ?? null) && <Check className="h-4 w-4 shrink-0 text-primary" />}
    </DropdownMenuItem>
  )
  return (
    <>
      {row(null, <TreePine className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />, t('part.whole'))}
      {parts.map((part) =>
        row(part.id, <GitBranch className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />, nameOf(part))
      )}
    </>
  )
}

/** What can be done about parts, among the actions of the tree picker. */
export function TreePartActions({ onNew }: { onNew: () => void }): JSX.Element | null {
  const { t } = useTranslation()
  const empty = useAppStore((s) => s.people.length === 0)
  const treeParts = useAppStore((s) => s.treeParts)
  const setTreeParts = useAppStore((s) => s.setTreeParts)
  const nameOf = usePartName()
  const open = useOpenPart()
  if (empty) return null

  const remove = (part: TreePart): void => {
    setTreeParts({ parts: treeParts.parts.filter((p) => p.id !== part.id), openId: null })
    toastUndo(t('part.removed', { name: nameOf(part) }), () => setTreeParts(treeParts))
  }
  return (
    <>
      <DropdownMenuItem onClick={onNew} className="gap-2" data-testid="tree-part-new">
        <GitFork className="h-4 w-4" /> {t('part.new')}
      </DropdownMenuItem>
      {open && (
        <DropdownMenuItem onClick={() => remove(open)} className="gap-2" data-testid="tree-part-remove">
          <X className="h-4 w-4" /> {t('part.remove')}
        </DropdownMenuItem>
      )}
    </>
  )
}
