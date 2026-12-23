import { Accessibility } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Segmented, type SegmentedOption } from '@/components/ui/segmented'
import { cn } from '@/lib/utils'
import { useSettings } from '@/store/useSettings'

function Choice<T extends string>({
  label,
  ...choice
}: {
  label: string
  value: T
  options: SegmentedOption<T>[]
  onChange: (value: T) => void
}): JSX.Element {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <Segmented {...choice} aria-label={label} size="sm" fill />
    </div>
  )
}

/** Contrast, text size and motion within reach on every page. The same settings
 *  are on the Settings page. */
export function AccessibilityMenu(): JSX.Element {
  const { t } = useTranslation()
  const { fontSize, setFontSize, contrast, setContrast, animations, setAnimations, reduceEffects, setReduceEffects } =
    useSettings()
  const changed = contrast === 'high' || fontSize !== 'medium' || !animations || reduceEffects
  const yesNo = (yes: string, no: string): SegmentedOption<string>[] => [
    { value: yes, label: t('common.yes') },
    { value: no, label: t('common.no') }
  ]

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="tool"
          title={t('a11y.title')}
          aria-label={t('a11y.title')}
          data-testid="nav-accessibility-flyout"
          className={cn(changed && 'text-primary')}
        >
          <Accessibility />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3.5 p-4">
        <p className="text-sm font-semibold">{t('a11y.title')}</p>
        <Choice
          label={t('a11y.contrast')}
          value={contrast}
          onChange={setContrast}
          options={[
            { value: 'normal', label: t('a11y.contrastNormal') },
            { value: 'high', label: t('a11y.contrastHigh') }
          ]}
        />
        <Choice
          label={t('settings.fontSize')}
          value={fontSize}
          onChange={setFontSize}
          options={[
            { value: 'small', label: t('settings.small') },
            { value: 'medium', label: t('settings.medium') },
            { value: 'large', label: t('settings.large') }
          ]}
        />
        <Choice
          label={t('settings.animations')}
          value={animations ? 'on' : 'off'}
          onChange={(v) => setAnimations(v === 'on')}
          options={yesNo('on', 'off')}
        />
        <Choice
          label={t('settings.reduceEffects')}
          value={reduceEffects ? 'on' : 'off'}
          onChange={(v) => setReduceEffects(v === 'on')}
          options={yesNo('on', 'off')}
        />
      </PopoverContent>
    </Popover>
  )
}
