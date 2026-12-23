import { memo, useState } from 'react'
import { EdgeLabelRenderer, getBezierPath, type EdgeProps } from '@xyflow/react'
import { jitterFor } from './nodeUtil'

/** How sure a connection is shows in its line: solid, dashed, or dotted and pale. */
const CERTAINTY: Record<string, { dash?: string; opacity: number }> = {
  verified: { opacity: 1 },
  suspicion: { dash: '11 9', opacity: 1 },
  theory: { dash: '2 9', opacity: 0.6 }
}

function Line({
  path,
  labelX,
  labelY,
  color,
  width,
  filter,
  edge: { data, label, selected }
}: {
  path: string
  labelX: number
  labelY: number
  color: string
  width: number
  filter?: string
  edge: EdgeProps
}): JSX.Element {
  const [hot, setHot] = useState(false)
  const { dash, opacity: strength } = CERTAINTY[data?.certainty as string] ?? CERTAINTY.verified
  const opacity = data?.dimmed ? 0.1 : strength
  return (
    <g style={{ filter, opacity, transition: 'opacity .2s' }}>
      {/* Wide and invisible: what the mouse takes hold of. */}
      <path
        d={path}
        fill="none"
        stroke="transparent"
        strokeWidth={28}
        style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
        onMouseEnter={() => setHot(true)}
        onMouseLeave={() => setHot(false)}
      />
      <path
        className={hot ? 'tm-rope-hot' : undefined}
        d={path}
        fill="none"
        stroke={(data?.color as string) || color}
        strokeWidth={selected ? width + 1 : width}
        strokeLinecap="round"
        strokeDasharray={dash}
        style={{ pointerEvents: 'none' }}
      />
      {label && (
        <EdgeLabelRenderer>
          <div
            className="tm-edge-label nodrag nopan"
            style={{ transform: `translate(-50%,-50%) translate(${labelX}px,${labelY}px)`, opacity }}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  )
}

/** On the plain board: a smooth curve from card to card. */
export const FuseEdge = memo(function FuseEdge(edge: EdgeProps): JSX.Element {
  const [path, labelX, labelY] = getBezierPath(edge)
  return <Line edge={edge} path={path} labelX={labelX} labelY={labelY} color="hsl(var(--primary))" width={2.2} />
})

/** On the cork board: a thread that hangs between two pins, tied exactly where they stick. */
export const ThreadEdge = memo(function ThreadEdge(edge: EdgeProps): JSX.Element {
  const from = jitterFor(`${edge.source}:${edge.sourceHandleId || 'top'}`)
  const to = jitterFor(`${edge.target}:${edge.targetHandleId || 'top'}`)
  const [x1, y1] = [edge.sourceX + from.dx, edge.sourceY + from.dy]
  const [x2, y2] = [edge.targetX + to.dx, edge.targetY + to.dy]
  const sag = Math.min(140, 24 + Math.hypot(x2 - x1, y2 - y1) * 0.16)
  const [x, y] = [(x1 + x2) / 2, (y1 + y2) / 2]
  return (
    <Line
      edge={edge}
      path={`M ${x1},${y1} Q ${x},${y + sag} ${x2},${y2}`}
      labelX={x}
      labelY={y + sag / 2}
      color="hsl(var(--thread))"
      width={2.6}
      filter="url(#thread-shadow)"
    />
  )
})
