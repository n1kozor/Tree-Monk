import { useEffect, useState, type CSSProperties, type InputHTMLAttributes, type ReactNode } from 'react'
import type { NodeProps } from '@xyflow/react'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { rotationFor } from '../nodeUtil'
import { useBoardStore, type BoardNodeData } from '../useBoardStore'
import { NodeHandles } from './NodeHandles'
import { ThreadPins } from './ThreadPins'

const SPRING = { type: 'spring', stiffness: 520, damping: 32 } as const

export const useCork = (): boolean => useBoardStore((s) => s.boardMode === 'corkboard')

/**
 * What every card on a board has: the handles for the threads, a little lift while
 * it is dragged and, on cork, its pins and a tilt as if pinned up by hand.
 */
export function BoardCard({
  node,
  width,
  tilt = 1,
  paper = 'cork-paper rounded-[2px]',
  frame,
  title,
  onOpen,
  className,
  style,
  children
}: {
  node: NodeProps
  width: number
  /** How much of the usual tilt. */
  tilt?: number
  /** What it is made of on cork. The plain board has the cards of the program. */
  paper?: string
  /** Around the card: what resizes it. */
  frame?: ReactNode
  title?: string
  /** On a double click. */
  onOpen?: () => void
  className?: string
  style?: CSSProperties
  children: ReactNode
}): JSX.Element {
  const cork = useCork()
  // What the wizard has laid out in columns stays straight.
  const rotate = cork && !(node.data as BoardNodeData).investigationCategory ? rotationFor(node.id) * tilt : 0
  return (
    <div className="relative" style={{ width, transform: rotate ? `rotate(${rotate}deg)` : undefined }}>
      {frame}
      <NodeHandles />
      {cork && <ThreadPins nodeId={node.id} />}
      <motion.div
        animate={{ scale: node.dragging ? 1.04 : 1 }}
        transition={SPRING}
        onDoubleClick={onOpen}
        title={title}
        style={style}
        className={cn(
          'relative w-full',
          cork
            ? `tm-paper ${paper}`
            : 'overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-sm transition-colors hover:border-primary/40',
          node.selected && 'ring-2 ring-primary',
          className
        )}
      >
        {children}
      </motion.div>
    </div>
  )
}

/** Whether a card is being written on: after a double click, or when its menu says so. */
export function useEditing(id: string, initially = false): [boolean, (on: boolean) => void] {
  const asked = useBoardStore((s) => s.editingNodeId === id)
  const requestEdit = useBoardStore((s) => s.requestEdit)
  const [editing, setEditing] = useState(initially)
  useEffect(() => {
    if (!asked) return
    setEditing(true)
    requestEdit(null)
  }, [asked, requestEdit])
  return [editing, setEditing]
}

/** A line to write on a card; Enter ends it. */
export function CardInput({ className, ...props }: InputHTMLAttributes<HTMLInputElement>): JSX.Element {
  return (
    <input
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className={cn(
        'nodrag w-full rounded-md bg-foreground/[0.08] px-1.5 py-0.5 text-sm outline-none placeholder:text-muted-foreground',
        className
      )}
      {...props}
    />
  )
}
