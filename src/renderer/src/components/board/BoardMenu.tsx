import { useRef, type ReactNode } from 'react'
import type { Edge, Node } from '@xyflow/react'
import { useTranslation } from 'react-i18next'
import { Eraser, ExternalLink, Pencil, Trash2, Unlink, UserRound, type LucideIcon } from 'lucide-react'
import type { EdgeCertainty } from '@shared/types'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { ListRow } from '@/components/ui/list-row'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { Segmented } from '@/components/ui/segmented'
import { Swatches } from '@/components/ui/swatches'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useBoardStore, type BoardNodeData } from './useBoardStore'

/** What was clicked, and where. Neither a card nor a thread: the board itself. */
export interface MenuTarget {
  x: number
  y: number
  nodeId?: string
  edgeId?: string
}

const colors = (hex: string[]): { key: string; color: string }[] => hex.map((color) => ({ key: color, color }))
const NOTE_COLORS = colors(['#fde68a', '#bfdbfe', '#bbf7d0', '#fecaca', '#e9d5ff', '#ffffff'])
const THREAD_COLORS = colors(['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7'])
const WIDTHS = [
  { value: 176, label: 'S' },
  { value: 224, label: 'M' },
  { value: 288, label: 'L' }
]
const CERTAINTIES: { key: EdgeCertainty; line: string; label: string }[] = [
  { key: 'verified', line: 'solid', label: 'board.certVerified' },
  { key: 'suspicion', line: 'dashed', label: 'board.certSuspicion' },
  { key: 'theory', line: 'dotted', label: 'board.certTheory' }
]

/** The menu at the pointer. Whatever is chosen in it closes it, except a colour or a size. */
export function BoardMenu({
  at,
  onClose,
  onRemove
}: {
  at: MenuTarget
  onClose: () => void
  onRemove: (ids: string[]) => void
}): JSX.Element {
  const { t } = useTranslation()
  const { nodes, edges } = useBoardStore()
  const node = nodes.find((n) => n.id === at.nodeId)
  const edge = edges.find((e) => e.id === at.edgeId)
  const pointer = useRef({ getBoundingClientRect: () => new DOMRect(at.x, at.y) })

  const row = (Icon: LucideIcon, label: string, act: () => void, danger = false, disabled = false): JSX.Element => (
    <ListRow
      disabled={disabled}
      onClick={() => {
        onClose()
        act()
      }}
      className={cn('gap-2.5 px-2.5 disabled:pointer-events-none disabled:opacity-40', danger && 'text-destructive')}
    >
      <Icon className="h-4 w-4" />
      {label}
    </ListRow>
  )

  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={pointer} />
      <PopoverContent className="w-64 divide-y divide-border/60 [&>*]:p-1.5" sideOffset={2}>
        {node ? (
          <OfNode node={node} row={row} onRemove={() => onRemove([node.id])} />
        ) : edge ? (
          <OfEdge edge={edge} row={row} onClose={onClose} onRemove={() => onRemove([edge.id])} />
        ) : (
          <div>
            {row(Unlink, t('board.clearThreads'), () => onRemove(edges.map((e) => e.id)), false, !edges.length)}
            {row(Eraser, t('board.clearBoard'), () => onRemove(nodes.map((n) => n.id)), true, !nodes.length)}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

type Row = (icon: LucideIcon, label: string, act: () => void, danger?: boolean) => ReactNode

function OfNode({ node, row, onRemove }: { node: Node<BoardNodeData>; row: Row; onRemove: () => void }): JSX.Element {
  const { t } = useTranslation()
  const { requestEdit, saveNodeData } = useBoardStore()
  const selectPerson = useAppStore((s) => s.selectPerson)
  const { kind, refId, color } = node.data
  const width = node.measured?.width ?? 0
  const nearest = WIDTHS.reduce((a, b) => (Math.abs(b.value - width) < Math.abs(a.value - width) ? b : a))
  return (
    <>
      {kind !== 'map' && (
        <div>
          {kind === 'person' && refId
            ? row(UserRound, t('board.openPerson'), () => selectPerson(refId))
            : kind === 'document' || kind === 'evidence'
              ? row(ExternalLink, t('board.openFile'), () => refId && void window.api.documents.open(refId))
              : row(Pencil, t('common.edit'), () => requestEdit(node.id))}
        </div>
      )}
      {kind !== 'zone' && (
        <div className="space-y-3 !p-3">
          <Field label={t('ctx.resize')}>
            <Segmented
              fill
              size="sm"
              value={nearest.value}
              options={WIDTHS}
              onChange={(chosen) => saveNodeData(node.id, { width: chosen })}
            />
          </Field>
          {kind === 'note' && (
            <Swatches
              label={t('ctx.color')}
              options={NOTE_COLORS}
              value={color ?? NOTE_COLORS[0].color}
              onChange={(chosen) => saveNodeData(node.id, { color: chosen })}
            />
          )}
        </div>
      )}
      <div>{row(Trash2, t('common.delete'), onRemove, true)}</div>
    </>
  )
}

function OfEdge({
  edge,
  row,
  onClose,
  onRemove
}: {
  edge: Edge
  row: Row
  onClose: () => void
  onRemove: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const { changeEdge, boardMode } = useBoardStore()
  const usual = boardMode === 'corkboard' ? 'hsl(var(--thread))' : 'hsl(var(--primary))'
  return (
    <>
      <div role="radiogroup" aria-label={t('board.certainty')}>
        <h3 className="tm-heading px-2.5 py-1.5">{t('board.certainty')}</h3>
        {CERTAINTIES.map(({ key, line, label }) => {
          const chosen = (edge.data?.certainty ?? 'verified') === key
          return (
            <ListRow
              key={key}
              role="radio"
              aria-checked={chosen}
              onClick={() => changeEdge(edge.id, { certainty: key })}
              className={cn('gap-2.5 px-2.5', chosen && 'tm-chosen')}
            >
              <span className="w-7 shrink-0 border-t-2 border-current" style={{ borderStyle: line }} />
              {t(label)}
            </ListRow>
          )
        })}
      </div>
      <div className="space-y-3 !p-3">
        <Field label={t('board.edgeLabel')}>
          <Input
            defaultValue={typeof edge.label === 'string' ? edge.label : ''}
            placeholder={t('board.edgeLabelPlaceholder')}
            onChange={(e) => changeEdge(edge.id, { label: e.target.value.trim() })}
            onKeyDown={(e) => e.key === 'Enter' && onClose()}
          />
        </Field>
        <Swatches
          label={t('ctx.edgeColor')}
          options={[{ key: 'usual', color: usual, title: t('ctx.reset') }, ...THREAD_COLORS]}
          value={(edge.data?.color as string | undefined) ?? usual}
          onChange={(color) => changeEdge(edge.id, { color: color === usual ? null : color })}
        />
      </div>
      <div>{row(Trash2, t('common.delete'), onRemove, true)}</div>
    </>
  )
}
