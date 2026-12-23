import { useTranslation } from 'react-i18next'
import { ChevronDown, ClipboardList, FileSearch, FileText, History, Users, type LucideIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Check } from '@/components/ui/check'
import type { InvestigationCategory, InvestigationClue } from '@/lib/boardWizard'
import { cn } from '@/lib/utils'

const CATEGORIES: { id: InvestigationCategory; icon: LucideIcon }[] = [
  { id: 'actions', icon: ClipboardList },
  { id: 'people', icon: Users },
  { id: 'facts', icon: FileText },
  { id: 'sources', icon: FileSearch },
  { id: 'research', icon: History }
]

/** What a card says besides its title: without one, its first line stands for it. */
const details = ({ label, content }: InvestigationClue): string =>
  (label ? content : content?.split('\n').slice(1).join('\n')) ?? ''

/** The cards a plan suggests, to tick those that go on the board. */
export function WizardPlan({
  clues,
  folded,
  onFold,
  isChosen,
  onChoose,
  onReset,
  disabled
}: {
  clues: InvestigationClue[]
  /** The groups of which only the heading is seen. */
  folded: InvestigationCategory[]
  onFold: (folded: InvestigationCategory[]) => void
  isChosen: (clue: InvestigationClue) => boolean
  onChoose: (clues: InvestigationClue[], chosen: boolean) => void
  /** Back to what was suggested, once something is different. */
  onReset?: () => void
  disabled: boolean
}): JSX.Element {
  const { t } = useTranslation()
  const ui = (key: string, values: Record<string, unknown> = {}): string => t(`board.wizard.v2.ui.${key}`, values)
  const none = !clues.some(isChosen)

  return (
    <>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="tm-heading">{ui('selection')}</h3>
          <p className="text-xs leading-5 text-muted-foreground">{ui(none ? 'emptySelection' : 'selectionHint')}</p>
        </div>
        {onReset && (
          <Button variant="outline" size="sm" disabled={disabled} onClick={onReset}>
            {ui('restoreSelection')}
          </Button>
        )}
      </div>

      {CATEGORIES.map(({ id, icon: Icon }) => {
        const cards = clues.filter((clue) => clue.category === id)
        if (!cards.length) return null
        const chosen = cards.filter(isChosen).length
        const open = !folded.includes(id)
        return (
          <section
            key={id}
            data-testid={`board-wizard-category-${id}`}
            className="overflow-hidden rounded-xl border border-border bg-card"
          >
            <div className="flex items-center gap-2.5 pl-3">
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 accent-primary"
                aria-label={ui('selectGroup', { category: ui(id) })}
                checked={chosen === cards.length}
                ref={(box) => {
                  if (box) box.indeterminate = chosen > 0 && chosen < cards.length
                }}
                disabled={disabled}
                onChange={() => onChoose(cards, chosen < cards.length)}
              />
              <button
                type="button"
                className="flex h-10 min-w-0 flex-1 items-center gap-2 pr-3 text-left text-sm font-semibold outline-none focus-visible:bg-accent"
                aria-label={ui('expandGroup', { category: ui(id) })}
                aria-expanded={open}
                onClick={() => onFold(open ? [...folded, id] : folded.filter((one) => one !== id))}
              >
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{ui(id)}</span>
                <span className="text-xs font-normal tabular-nums text-muted-foreground">
                  {chosen}/{cards.length}
                </span>
                <ChevronDown
                  className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
                />
              </button>
            </div>
            {open && (
              <div className="divide-y divide-border/60 border-t border-border/60">
                {cards.map((clue) => (
                  <Check
                    key={clue.id}
                    data-testid={`board-wizard-clue-${clue.id}`}
                    className="px-3 py-2 hover:bg-accent/50"
                    checked={isChosen(clue)}
                    disabled={disabled}
                    onChange={(on) => onChoose([clue], on)}
                    label={
                      <span className="flex flex-wrap items-center gap-x-2">
                        <span className="min-w-0 break-words font-medium">
                          {clue.label || clue.content?.split('\n')[0] || t('board.addNote')}
                        </span>
                        {clue.priority === 'high' && <Badge tone="time">{ui('highPriority')}</Badge>}
                      </span>
                    }
                    note={
                      details(clue) && (
                        <span className="block max-h-36 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]">
                          {details(clue)}
                        </span>
                      )
                    }
                  />
                ))}
              </div>
            )}
          </section>
        )
      })}
    </>
  )
}
