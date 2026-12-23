import { memo, useMemo, useRef } from 'react'
import { hierarchy, tree as d3tree, type HierarchyPointNode } from 'd3-hierarchy'
import { Users } from 'lucide-react'
import type { TreeNodeDatum } from '@shared/types'
import { uprightElbow } from '@/lib/elbow'
import { cn, formatName } from '@/lib/utils'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { CANVAS_INSET } from '@/components/layout/Canvas'
import { usePedigreeSettings, labelStyle } from '@/store/usePedigreeSettings'
import { PanZoom, useTreeLod } from './PanZoom'

const CARD_W = 210
const CARD_H = 60
const GAP_X = 26
const LEVEL_H = 128
const PAD = 16

type Node = HierarchyPointNode<TreeNodeDatum>
interface Layout {
  nodes: Node[]
  links: { source: Node; target: Node }[]
  width: number
  height: number
  /** From d3's coordinates, where the root is at 0, to those of the drawing. */
  left: number
  top: number
}

function layOut(data: TreeNodeDatum): Layout {
  const root = d3tree<TreeNodeDatum>().nodeSize([CARD_W + GAP_X, LEVEL_H])(
    hierarchy<TreeNodeDatum>(data, (d) => d.children)
  )
  const nodes = root.descendants()
  let [x0, x1, y1] = [0, 0, 0]
  for (const n of nodes) {
    x0 = Math.min(x0, n.x)
    x1 = Math.max(x1, n.x)
    y1 = Math.max(y1, n.y)
  }
  return {
    nodes,
    links: root.links(),
    width: x1 - x0 + CARD_W + PAD * 2,
    height: y1 + CARD_H + PAD * 2,
    left: PAD + CARD_W / 2 - x0,
    top: PAD
  }
}

const Cards = memo(function Cards({
  layout: { nodes, links, width, height, left, top },
  onSelect
}: {
  layout: Layout
  onSelect: (personId: string) => void
}): JSX.Element {
  const lod = useTreeLod()
  const labelStrength = usePedigreeSettings((s) => s.labelStrength)
  const downAt = useRef<{ x: number; y: number } | null>(null)

  // Dragging the tree can start on a card; only a still click opens it.
  const pick = (personId: string | undefined, e: { clientX: number; clientY: number }): void => {
    const d = downAt.current
    if (!personId) return
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return
    onSelect(personId)
  }

  return (
    <div
      className="relative"
      style={{ width, height }}
      onMouseDown={(e) => (downAt.current = { x: e.clientX, y: e.clientY })}
    >
      <svg width={width} height={height} className="pointer-events-none absolute inset-0">
        {links.map(({ source, target }, i) => (
          <path
            key={i}
            d={uprightElbow(source.x + left, source.y + top + CARD_H, target.x + left, target.y + top, { corner: 12 })}
            fill="none"
            className="stroke-foreground/20"
            strokeWidth={1.5}
          />
        ))}
      </svg>

      {nodes.map((n, i) => {
        const { personId, sex, given, surname, name, birthYear, deathYear, children } = n.data
        const full = formatName(given, surname) || name || '—'
        const years = [birthYear, deathYear].filter(Boolean).join('–')
        return (
          <button
            key={personId ?? `n-${i}`}
            onClick={(e) => pick(personId, e)}
            title={years ? `${full} · ${years}` : full}
            style={{ left: n.x + left - CARD_W / 2, top: n.y + top, width: CARD_W, height: CARD_H }}
            className={cn(
              'tm-card group absolute flex items-center gap-2.5 px-2.5 text-left transition-[box-shadow,border-color] hover:border-primary/50 hover:shadow-md',
              n.depth === 0 && 'border-primary/60 ring-1 ring-primary/30'
            )}
          >
            <PersonAvatar personId={personId ?? ''} name={full} sex={sex} noPhoto={lod !== 'full'} className="h-9 w-9" />
            <span className="min-w-0 flex-1">
              <span
                className="block truncate text-[13px] font-semibold leading-[18px] group-hover:text-primary"
                style={labelStyle(labelStrength, 13)}
              >
                {full}
              </span>
              <span className="block truncate text-xs leading-4 text-muted-foreground">{years || ' '}</span>
            </span>
            {!!children?.length && (
              <span className="flex shrink-0 items-center gap-1 text-xs tabular-nums text-muted-foreground">
                <Users className="h-3 w-3" />
                {children.length}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
})

/** Everybody who comes from one person: that person on top, every generation of
 *  children in a row below. */
export function DescendantTree({
  data,
  refit,
  onSelect
}: {
  data: TreeNodeDatum
  /** Another number brings the whole tree back into view. */
  refit: number
  onSelect: (personId: string) => void
}): JSX.Element {
  const layout = useMemo(() => layOut(data), [data])
  return (
    <PanZoom
      fitKey={`${data.personId}:${layout.width}:${layout.height}:${refit}`}
      contentWidth={layout.width}
      contentHeight={layout.height}
      inset={CANVAS_INSET}
      minScale={0.05}
    >
      <Cards layout={layout} onSelect={onSelect} />
    </PanZoom>
  )
}
