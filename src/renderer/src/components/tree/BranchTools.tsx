import { useTranslation } from 'react-i18next'
import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react'
import { GroupedTool, ToolGroup } from '@/components/layout/Canvas'

/** Opens and closes the branches of a tree, all at once or along one line. */
export function BranchTools({
  onExpandAll,
  onCollapseAll,
  onExpandLine
}: {
  onExpandAll: () => void
  onCollapseAll: () => void
  onExpandLine: (side: 'father' | 'mother') => void
}): JSX.Element {
  const { t } = useTranslation()
  const tool = (label: string, icon: JSX.Element, onClick: () => void): JSX.Element => (
    <GroupedTool icon={icon} title={label} onClick={onClick}>
      <span className="hidden xl:inline">{label}</span>
    </GroupedTool>
  )
  return (
    <ToolGroup>
      {tool(t('tree.expandAll'), <ChevronsUpDown />, onExpandAll)}
      {tool(t('tree.collapseAll'), <ChevronsDownUp />, onCollapseAll)}
      <span className="mx-1 h-4 w-px bg-border" />
      {tool(
        t('tree.paternalLine'),
        <span className="text-base leading-none text-sky-600 dark:text-sky-400">♂</span>,
        () => onExpandLine('father')
      )}
      {tool(
        t('tree.maternalLine'),
        <span className="text-base leading-none text-pink-600 dark:text-pink-400">♀</span>,
        () => onExpandLine('mother')
      )}
    </ToolGroup>
  )
}
