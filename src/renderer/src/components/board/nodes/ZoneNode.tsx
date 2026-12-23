import { memo } from 'react'
import { NodeResizer, type NodeProps } from '@xyflow/react'
import { Layers } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { useBoardStore, type BoardNodeData } from '../useBoardStore'
import { useCork, useEditing } from './BoardCard'

const COLORS = ['#6366f1', '#ef4444', '#22c55e', '#eab308', '#a855f7', '#0ea5e9']

/** A coloured sheet under the cards that belong together; it takes them along. */
function ZoneNodeImpl({ id, data: nodeData, selected }: NodeProps): JSX.Element {
  const { t } = useTranslation()
  const data = nodeData as BoardNodeData
  const cork = useCork()
  const save = useBoardStore((s) => s.saveNodeData)
  /** The steps of the search on this sheet, and how many of them are done. */
  const steps = useBoardStore((s) => {
    const all = s.nodes.filter((n) => n.data.parentZoneId === id && n.data.researchAction)
    return `${all.filter((n) => n.data.actionDone).length}/${all.length}`
  })
  const [done, total] = steps.split('/').map(Number)
  const [editing, setEditing] = useEditing(id)
  const color = data.color ?? COLORS[0]

  return (
    <div className={cn('relative h-full w-full', cork && 'tm-paper', selected && 'rounded-lg ring-2 ring-primary/60')}>
      <div
        className={cork ? 'tm-zone-paper' : 'absolute inset-0 rounded-xl border'}
        style={
          cork
            ? { ['--zone' as string]: color }
            : {
                borderColor: `color-mix(in srgb, ${color} 45%, transparent)`,
                backgroundColor: `color-mix(in srgb, ${color} 7%, hsl(var(--card)))`
              }
        }
      />
      <NodeResizer
        isVisible={selected}
        minWidth={180}
        minHeight={120}
        lineClassName="!border-transparent"
        handleClassName="!h-3 !w-3 !rounded-sm !border-2 !bg-background"
        handleStyle={{ borderColor: color }}
        onResizeEnd={(_, { width, height }) => save(id, { width: Math.round(width), height: Math.round(height) })}
      />
      {/* The tab one takes the sheet by. */}
      <div
        className="absolute -top-3 left-3 flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-white shadow-md"
        style={{ background: `color-mix(in srgb, ${color} 85%, black)` }}
        onDoubleClick={() => setEditing(true)}
      >
        <Layers className="h-3 w-3" />
        {editing ? (
          <input
            autoFocus
            className="nodrag w-40 bg-transparent outline-none placeholder:text-white/60"
            defaultValue={data.label ?? ''}
            placeholder={t('board.addZone')}
            onBlur={(e) => {
              save(id, { label: e.target.value.trim() })
              setEditing(false)
            }}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        ) : (
          <span className="max-w-[40rem] truncate" title={data.label || undefined}>
            {data.label || t('board.addZone')}
          </span>
        )}
        {total > 0 && (
          <span data-testid="board-action-progress" className="ml-1 whitespace-nowrap rounded-full bg-white/20 px-2 py-0.5">
            {t('board.wizard.v2.progress', { done, total })}
          </span>
        )}
      </div>
      {data.investigationColumns?.map((title, i) => (
        <div
          key={i}
          className="pointer-events-none absolute top-7 border-b border-foreground/20 pb-2 text-xs font-semibold text-foreground/80 [overflow-wrap:anywhere]"
          style={{ left: 36 + i * 356, width: 300 }}
        >
          {title}
        </div>
      ))}
      {selected && (
        <div className="nodrag absolute -bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5 rounded-full border border-border bg-popover px-2 py-1 shadow-lg">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              aria-pressed={c === color}
              onClick={() => save(id, { color: c })}
              className="h-4 w-4 rounded-full ring-1 ring-inset ring-black/20 aria-pressed:outline aria-pressed:outline-2 aria-pressed:outline-offset-1 aria-pressed:outline-primary"
              style={{ background: c }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

export const ZoneNode = memo(ZoneNodeImpl)
