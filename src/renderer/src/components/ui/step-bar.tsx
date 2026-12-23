import { cn } from '@/lib/utils'

/** How far along a dialog of several steps is. */
export function StepBar({ step, of }: { step: number; of: number }): JSX.Element {
  return (
    <div className="flex gap-1.5" aria-hidden>
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className={cn('h-1 flex-1 rounded-full', i < step ? 'bg-primary' : 'bg-secondary')} />
      ))}
    </div>
  )
}
