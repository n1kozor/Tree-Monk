import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

const RAINBOW = 'conic-gradient(#f43f5e, #f59e0b, #10b981, #0ea5e9, #8b5cf6, #f43f5e)'

/** The two choices that are not a colour of their own. */
const LOOKS: Record<string, { background: string; title: string }> = {
  auto: { background: 'linear-gradient(135deg, #f5f5f4 50%, #18181b 50%)', title: 'tree.swatchAuto' },
  accent: { background: 'hsl(var(--primary))', title: 'tree.swatchAccent' }
}

/** A row of colours, and one more to mix one's own. */
export function Swatches({
  label,
  options,
  value,
  onChange
}: {
  label: string
  options: readonly { key: string; color: string; title?: string }[]
  value: string
  onChange: (color: string) => void
}): JSX.Element {
  const { t } = useTranslation()
  const own = !options.some((o) => o.color === value)
  const dot = 'h-6 w-6 rounded-full ring-1 ring-inset ring-foreground/15 transition-transform hover:scale-110'
  const chosen = 'outline outline-2 outline-offset-2 outline-primary'
  return (
    <div role="group" aria-label={label} className="space-y-2">
      <span className="block text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        {options.map(({ key, color, title = LOOKS[color] && t(LOOKS[color].title) }) => (
          <button
            key={key}
            type="button"
            aria-pressed={value === color}
            aria-label={title ?? color}
            title={title}
            onClick={() => onChange(color)}
            className={cn(dot, value === color && chosen)}
            style={{ background: LOOKS[color]?.background ?? color }}
          />
        ))}
        <label
          title={t('tree.customColor')}
          className={cn(dot, 'relative cursor-pointer overflow-hidden', own && chosen)}
          style={{ background: own ? value : RAINBOW }}
        >
          <input
            type="color"
            aria-label={t('tree.customColor')}
            value={value.startsWith('#') ? value : '#10b981'}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      </div>
    </div>
  )
}
