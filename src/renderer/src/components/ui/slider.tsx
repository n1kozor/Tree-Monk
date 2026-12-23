import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface SliderProps {
  value: number
  min?: number
  max: number
  step?: number
  onChange: (value: number) => void
  className?: string
  'data-testid'?: string
}

/** The slider alone; `label` for those who cannot see what it belongs to. */
export function Slider({
  label,
  value,
  min = 0,
  max,
  step = 1,
  onChange,
  className,
  'data-testid': testId
}: SliderProps & { label?: string }): JSX.Element {
  return (
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      data-testid={testId}
      style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
      className={cn('tm-slider block w-full cursor-pointer appearance-none bg-transparent', className)}
    />
  )
}

/** A number to be set by feel: its name, its value, and the slider under them. */
export function SliderRow({
  label,
  format = String,
  className,
  ...slider
}: SliderProps & { label: ReactNode; format?: (value: number) => string }): JSX.Element {
  return (
    <label className={cn('block', className)}>
      <span className="flex items-baseline justify-between gap-3 text-xs font-medium text-muted-foreground">
        {label}
        <span className="tabular-nums text-foreground">{format(slider.value)}</span>
      </span>
      <Slider className="mt-1" {...slider} />
    </label>
  )
}

/** Both ends of a range, on one track. */
export function RangeSlider({
  label,
  from,
  to,
  min,
  max,
  onChange
}: {
  label: string
  from: number
  to: number
  min: number
  max: number
  onChange: (from: number, to: number) => void
}): JSX.Element {
  const share = (value: number): string => `${((value - min) / Math.max(1, max - min)) * 100}%`
  const end = (value: number, set: (value: number) => void): JSX.Element => (
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      value={value}
      onChange={(e) => set(Number(e.target.value))}
      className="tm-range pointer-events-none absolute inset-0 w-full appearance-none bg-transparent"
    />
  )
  return (
    <div role="group" aria-label={label} className="relative h-4">
      <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-muted-foreground/25" />
      <span
        className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-primary"
        style={{ left: share(from), width: `calc(${share(to)} - ${share(from)})` }}
      />
      {end(from, (value) => onChange(Math.min(value, to), to))}
      {end(to, (value) => onChange(from, Math.max(value, from)))}
    </div>
  )
}

export const percent = (value: number): string => `${Math.round(value * 100)}%`
