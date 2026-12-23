import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Card, CardHeader } from '@/components/ui/card'
import type { Tone } from '@/components/ui/icon-tile'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

/** Settings that belong together, under their heading. */
export function SettingsCard({
  icon,
  tone,
  title,
  note,
  aside,
  children,
  'data-testid': testId
}: {
  icon: LucideIcon
  tone?: Tone
  title: string
  note?: string
  /** To the right of the heading. */
  aside?: ReactNode
  children: ReactNode
  'data-testid'?: string
}): JSX.Element {
  return (
    <Card data-testid={testId}>
      <CardHeader icon={icon} tone={tone} title={title} note={note}>
        {aside}
      </CardHeader>
      <div className="divide-y divide-border/50 pb-1.5">{children}</div>
    </Card>
  )
}

interface SettingProps {
  icon?: LucideIcon
  title: string
  note?: ReactNode
}

function Words({ icon: Icon, title, note }: SettingProps): JSX.Element {
  return (
    <>
      {Icon && <Icon className={cn('h-4 w-4 shrink-0 text-muted-foreground', note && 'mt-0.5 self-start')} />}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium leading-5">{title}</span>
        {note && <span className="block text-xs leading-4 text-muted-foreground">{note}</span>}
      </span>
    </>
  )
}

const ROW = 'flex items-center gap-3 px-5 py-3'

/** One setting: what it is about, and the control for it. */
export function SettingRow({ children, ...words }: SettingProps & { children?: ReactNode }): JSX.Element {
  return (
    <div className={ROW}>
      <Words {...words} />
      <div className="flex shrink-0 items-center gap-1.5">{children}</div>
    </div>
  )
}

/** A setting that is on or off; the whole row takes the click. */
export function SettingSwitch({
  checked,
  onChange,
  ...words
}: SettingProps & { checked: boolean; onChange: (checked: boolean) => void }): JSX.Element {
  return (
    <label className={cn(ROW, 'cursor-pointer')}>
      <Words {...words} />
      <Switch checked={checked} onChange={onChange} />
    </label>
  )
}
