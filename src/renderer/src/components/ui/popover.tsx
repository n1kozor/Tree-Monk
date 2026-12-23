import * as React from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { cn } from '@/lib/utils'

const Popover = PopoverPrimitive.Root
const PopoverTrigger = PopoverPrimitive.Trigger
const PopoverClose = PopoverPrimitive.Close
const PopoverAnchor = PopoverPrimitive.Anchor

/** A small sheet of glass next to the button that opened it. */
const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = 'start', sideOffset = 6, ...props }, ref) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      collisionPadding={8}
      className={cn(
        'glass-strong z-50 max-h-[var(--radix-popover-content-available-height)] overflow-y-auto rounded-2xl text-popover-foreground outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
        className
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
))
PopoverContent.displayName = PopoverPrimitive.Content.displayName

const stay = (e: Event): void => e.preventDefault()

/**
 * The list under a text field, while one goes on typing in it. Goes into the
 * `relative` box around the field, yet floats above everything: neither a card
 * nor a dialog cuts it off. When to open and close it is up to the field.
 */
function DropList({
  open,
  className,
  ...props
}: { open: boolean } & React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>): JSX.Element {
  return (
    <Popover open={open}>
      <PopoverPrimitive.Anchor className="pointer-events-none absolute inset-0" />
      <PopoverContent
        onOpenAutoFocus={stay}
        onCloseAutoFocus={stay}
        sideOffset={4}
        className={cn('max-h-64 w-[var(--radix-popover-trigger-width)] min-w-[12rem] p-1', className)}
        {...props}
      />
    </Popover>
  )
}

/** One line of a <DropList>. Taking it leaves the focus in the field. */
const DropListItem = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }
>(({ active, className, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    role="option"
    aria-selected={active}
    tabIndex={-1}
    onMouseDown={(e) => e.preventDefault()}
    className={cn(
      'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px]',
      active ? 'bg-accent text-accent-foreground' : 'hover:bg-accent',
      className
    )}
    {...props}
  />
))
DropListItem.displayName = 'DropListItem'

export { Popover, PopoverTrigger, PopoverAnchor, PopoverContent, PopoverClose, DropList, DropListItem }
