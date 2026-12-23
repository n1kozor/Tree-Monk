import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ChevronDown,
  Copy,
  Eraser,
  LayoutDashboard,
  LayoutGrid,
  Pencil,
  Pin,
  Plus,
  SquareKanban,
  Trash2,
  UserPlus,
  Wand2
} from 'lucide-react'
import type { BoardNodeKind } from '@shared/types'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { NameDialog } from '@/components/common/NameDialog'
import { PersonPopover } from '@/components/common/PersonField'
import { CanvasBar, GroupedTool, ToolButton, ToolGroup } from '@/components/layout/Canvas'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { ListRow } from '@/components/ui/list-row'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Segmented } from '@/components/ui/segmented'
import { fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { KINDS } from './kinds'
import { PlaceFinder } from './PlaceFinder'
import { useBoardName, useBoardStore } from './useBoardStore'

/** Which of the boards is open, and all that can be done with it. */
function BoardSwitcher({ onRemove }: { onRemove: (ids: string[]) => void }): JSX.Element {
  const { t } = useTranslation()
  const { boards, nodes, currentBoardId, switchBoard, createBoard, renameBoard, removeBoard, duplicateBoard } =
    useBoardStore()
  const nameOf = useBoardName()
  const [asking, setAsking] = useState<'new' | 'rename' | 'delete' | null>(null)
  const name = nameOf(boards.find((b) => b.id === currentBoardId))
  const done = (open: boolean): void => {
    if (!open) setAsking(null)
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <ToolButton
            title={t('boards.switch')}
            data-testid="board-switch"
            icon={
              <>
                <SquareKanban />
                <span className="max-w-40 truncate">{name}</span>
                <ChevronDown className="!h-3.5 !w-3.5 text-muted-foreground" />
              </>
            }
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <div className="max-h-72 overflow-y-auto">
            {boards.map((board) => (
              <DropdownMenuCheckboxItem
                key={board.id}
                checked={board.id === currentBoardId}
                onSelect={() => board.id !== currentBoardId && void switchBoard(board.id)}
              >
                <span className="truncate">{nameOf(board)}</span>
              </DropdownMenuCheckboxItem>
            ))}
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setAsking('new')}>
            <Plus className="h-4 w-4" />
            {t('boards.new')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setAsking('rename')}>
            <Pencil className="h-4 w-4" />
            {t('boards.rename')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void duplicateBoard(currentBoardId, `${name} ${t('boards.copySuffix')}`)}>
            <Copy className="h-4 w-4" />
            {t('boards.duplicate')}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!nodes.length} onSelect={() => onRemove(nodes.map((n) => n.id))}>
            <Eraser className="h-4 w-4" />
            {t('board.clearBoard')}
          </DropdownMenuItem>
          {boards.length > 1 && (
            <DropdownMenuItem onSelect={() => setAsking('delete')} className="text-destructive focus:text-destructive">
              <Trash2 className="h-4 w-4" />
              {t('boards.delete')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <NameDialog
        open={asking === 'new'}
        onOpenChange={done}
        title={t('boards.newTitle')}
        initial={`${t('boards.defaultName')} ${boards.length + 1}`}
        placeholder={t('boards.namePlaceholder')}
        submitLabel={t('boards.create')}
        onSubmit={(newName) => void createBoard(newName)}
      />
      <NameDialog
        open={asking === 'rename'}
        onOpenChange={done}
        title={t('boards.rename')}
        initial={name}
        submitLabel={t('common.save')}
        onSubmit={(newName) => void renameBoard(currentBoardId, newName)}
      />
      <ConfirmDialog
        open={asking === 'delete'}
        onOpenChange={done}
        title={t('boards.delete')}
        confirmLabel={t('common.delete')}
        onConfirm={() => void removeBoard(currentBoardId)}
      >
        {t('boards.deleteConfirm', { name })}
      </ConfirmDialog>
    </>
  )
}

/** The tools of the investigation board: which one, what to put on it, how it looks. */
export function BoardBar({
  spawnAt,
  onWizard,
  onOrganized,
  onRemove
}: {
  /** Where on the board something new goes. */
  spawnAt: () => { x: number; y: number }
  onWizard: () => void
  /** The cards have moved. */
  onOrganized: () => void
  onRemove: (ids: string[]) => void
}): JSX.Element {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const { boardMode, setBoardMode, organize, add, addDocuments } = useBoardStore()
  const [mapOpen, setMapOpen] = useState(false)

  const look = (kind: BoardNodeKind, label: string): { icon: JSX.Element; title: string; children: JSX.Element } => {
    const Icon = KINDS[kind].icon
    return {
      icon: <Icon style={{ color: KINDS[kind].color }} />,
      title: label,
      children: <span className="group-data-[tight]/bar:hidden">{label}</span>
    }
  }

  return (
    <CanvasBar
      end={
        <Segmented
          floating
          aria-label={t('board.look')}
          value={boardMode}
          onChange={setBoardMode}
          options={[
            { value: 'corkboard', title: t('board.modeCork'), icon: <Pin className="h-4 w-4" />, label: '' },
            { value: 'flat', title: t('board.modeFlat'), icon: <LayoutDashboard className="h-4 w-4" />, label: '' }
          ]}
        />
      }
    >
      <BoardSwitcher onRemove={onRemove} />
      <ToolGroup>
        <PersonPopover
          onPick={(id) => {
            const person = peopleById.get(id)
            if (person) add('person', spawnAt(), { refId: id, label: fullName(person) })
          }}
          footer={
            <ListRow onClick={() => add('person', spawnAt())}>
              <UserPlus className="h-4 w-4 text-muted-foreground" />
              {t('board.newPerson')}
            </ListRow>
          }
        >
          <GroupedTool {...look('person', t('board.addPerson'))} />
        </PersonPopover>
        <GroupedTool {...look('note', t('board.addNote'))} onClick={() => add('note', spawnAt())} />
        <GroupedTool {...look('mystery', t('board.addMystery'))} onClick={() => add('mystery', spawnAt())} />
        <GroupedTool {...look('evidence', t('board.addEvidence'))} onClick={() => void addDocuments(spawnAt())} />
        <GroupedTool {...look('link', t('board.addLink'))} onClick={() => add('link', spawnAt())} />
        <Popover open={mapOpen} onOpenChange={setMapOpen}>
          <PopoverTrigger asChild>
            <GroupedTool {...look('map', t('board.addMap'))} />
          </PopoverTrigger>
          <PopoverContent className="w-80">
            <PlaceFinder
              onPick={({ name, lat, lon }) => {
                add('map', spawnAt(), { label: name.split(',').slice(0, 2).join(',').trim(), content: `${lat},${lon}` })
                setMapOpen(false)
              }}
            />
          </PopoverContent>
        </Popover>
        <GroupedTool {...look('zone', t('board.addZone'))} onClick={() => add('zone', spawnAt())} />
      </ToolGroup>
      <ToolButton
        icon={<LayoutGrid />}
        title={t('boards.organize')}
        onClick={() => void organize().then(onOrganized)}
      >
        {t('boards.organize')}
      </ToolButton>
      <Button onClick={onWizard} title={t('board.wizard.button')} data-testid="board-wizard">
        <Wand2 />
        <span className="group-data-[tight]/bar:hidden">{t('board.wizard.button')}</span>
      </Button>
    </CanvasBar>
  )
}
