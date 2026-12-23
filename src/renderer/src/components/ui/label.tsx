import * as React from 'react'
import * as LabelPrimitive from '@radix-ui/react-label'
import { cn } from '@/lib/utils'

const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root
    ref={ref}
    className={cn(
      'text-xs font-medium text-muted-foreground peer-disabled:cursor-not-allowed peer-disabled:opacity-70',
      className
    )}
    {...props}
  />
))
Label.displayName = LabelPrimitive.Root.displayName

/** A control under its name, with a line of explanation where it needs one. */
function Field({
  label,
  note,
  className,
  children
}: {
  label: React.ReactNode
  note?: React.ReactNode
  className?: string
  children: React.ReactNode
}): JSX.Element {
  return (
    <div className={cn('min-w-0 space-y-1.5', className)}>
      <span className="block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
      {note && <p className="text-xs leading-4 text-muted-foreground">{note}</p>}
    </div>
  )
}

export { Label, Field }
