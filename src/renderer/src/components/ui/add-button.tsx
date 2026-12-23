import { Plus } from 'lucide-react'
import { Button, type ButtonProps } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Adds one more to what it stands beside, without drawing attention to itself. */
export function AddButton({ className, children, ...props }: ButtonProps): JSX.Element {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={cn('gap-1.5 px-2.5 text-muted-foreground hover:text-foreground', className)}
      {...props}
    >
      <Plus />
      {children}
    </Button>
  )
}
