import * as React from 'react'
import type { LucideIcon } from 'lucide-react'
import { IconTile, type Tone } from '@/components/ui/icon-tile'
import { cn } from '@/lib/utils'

/** The sheet content sits on. Whatever floats above it is `glass` instead. */
export const Card = React.forwardRef<HTMLElement, React.HTMLAttributes<HTMLElement>>(({ className, ...props }, ref) => (
  <section ref={ref} className={cn('tm-card', className)} {...props} />
))
Card.displayName = 'Card'

/** A card that opens something as a whole. */
export const CardButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(
  ({ className, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'tm-card tm-card-link text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
      {...props}
    />
  )
)
CardButton.displayName = 'CardButton'

/** Icon, title and one line of explanation; what belongs to the whole card goes
 *  to the right. */
export function CardHeader({
  icon,
  tone,
  title,
  note,
  children,
  className
}: {
  icon?: LucideIcon
  tone?: Tone
  title: React.ReactNode
  note?: React.ReactNode
  children?: React.ReactNode
  className?: string
}): JSX.Element {
  return (
    <header className={cn('flex min-h-[3.75rem] items-center gap-3 px-5 pb-1.5 pt-3.5', className)}>
      {icon && <IconTile icon={icon} tone={tone} size="sm" />}
      <div className="min-w-0 flex-1">
        <h2 className="line-clamp-2 text-sm font-semibold leading-5">{title}</h2>
        {note && <p className="text-xs leading-4 text-muted-foreground">{note}</p>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </header>
  )
}

export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>): JSX.Element {
  return <div className={cn('px-5 pb-5 pt-1', className)} {...props} />
}

/** The usual card: a heading, and what stands under it. */
export function SectionCard({
  icon,
  tone,
  title,
  note,
  aside,
  className,
  bodyClassName,
  children
}: {
  icon: LucideIcon
  tone?: Tone
  title: React.ReactNode
  note?: React.ReactNode
  /** To the right of the heading. */
  aside?: React.ReactNode
  className?: string
  bodyClassName?: string
  children?: React.ReactNode
}): JSX.Element {
  const empty = !React.Children.toArray(children).length
  return (
    <Card className={cn('flex flex-col', className)}>
      <CardHeader icon={icon} tone={tone} title={title} note={note} className={cn(empty && 'pb-3.5')}>
        {aside}
      </CardHeader>
      {!empty && <CardBody className={cn('flex-1', bodyClassName)}>{children}</CardBody>}
    </Card>
  )
}
