import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Check, FileText, Info, TreeDeciduous, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CardButton } from '@/components/ui/card'
import { DialogFooter } from '@/components/ui/dialog'
import { IconTile } from '@/components/ui/icon-tile'

type Mode = 'fs' | 'manual'

/** What each mode means, as translation keys. */
const MODES: Record<Mode, { icon: LucideIcon; title: string; note: string; points: string[]; restriction: string }> = {
  fs: {
    icon: TreeDeciduous,
    title: 'start.fsTitle',
    note: 'start.fsDesc',
    points: ['start.fsP1', 'start.fsP2', 'start.fsP3', 'start.fsP4'],
    restriction: 'start.fsRestriction'
  },
  manual: {
    icon: FileText,
    title: 'start.manualTitle',
    note: 'start.manualDesc',
    points: ['start.mP1', 'start.mP2', 'start.mP3', 'start.mP4'],
    restriction: 'start.mRestriction'
  }
}

/**
 * FamilySearch or by hand. A family tree is one or the other for good, so the choice
 * is confirmed only after reading what it means.
 */
export function ModeChooser({ onDone }: { onDone: (fs: boolean) => void }): JSX.Element {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<Mode>()

  if (!picked)
    return (
      <div className="grid grid-cols-2 gap-3">
        {(Object.keys(MODES) as Mode[]).map((mode) => (
          <CardButton
            key={mode}
            onClick={() => setPicked(mode)}
            className="flex flex-col items-start gap-3 p-4"
            data-testid={`start-${mode}`}
          >
            <IconTile icon={MODES[mode].icon} />
            <span className="text-sm font-semibold">{t(MODES[mode].title)}</span>
            <span className="text-[13px] leading-5 text-muted-foreground">{t(MODES[mode].note)}</span>
          </CardButton>
        ))}
      </div>
    )

  const mode = MODES[picked]
  return (
    <>
      <div className="tm-card space-y-4 p-4">
        <div className="flex items-center gap-3">
          <IconTile icon={mode.icon} />
          <div className="min-w-0">
            <p className="text-sm font-semibold">{t(mode.title)}</p>
            <p className="text-xs text-muted-foreground">{t('start.confirmIntro')}</p>
          </div>
        </div>
        <ul className="space-y-2">
          {mode.points.map((point) => (
            <li key={point} className="flex items-start gap-2.5 text-[13px] leading-5">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              {t(point)}
            </li>
          ))}
        </ul>
        <p className="flex items-start gap-2.5 border-t border-border/60 pt-3 text-[13px] leading-5 text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          {t(mode.restriction)}
        </p>
      </div>
      <DialogFooter>
        <Button variant="outline" className="mr-auto" onClick={() => setPicked(undefined)}>
          <ArrowLeft />
          {t('start.back')}
        </Button>
        <Button onClick={() => onDone(picked === 'fs')} data-testid="start-confirm">
          {t('start.confirmBtn')}
        </Button>
      </DialogFooter>
    </>
  )
}
