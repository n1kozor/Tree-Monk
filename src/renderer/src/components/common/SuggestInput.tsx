import { useEffect, useMemo, useState } from 'react'
import type { InputHTMLAttributes, KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { DropList, DropListItem } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import {
  matchSuggestions,
  splitLastWord,
  suggestionEntries,
  tally,
  type SuggestEntry,
  type SuggestKind
} from '@/lib/suggestions'

export interface SuggestListState {
  open: boolean
  items: SuggestEntry[]
  active: number
  setActive: (i: number) => void
  /** Opens the list (call on typing — never on mere focus). */
  show: () => void
  hide: () => void
  pick: (value: string) => void
  /** Arrow keys / Enter / Tab for the list; true when the key was consumed. */
  onKeyDown: (e: ReactKeyboardEvent) => boolean
}

/** Of given values, this many are listed before anything is typed. */
const MOST_AT_ONCE = 60

/** What a list suggests: the open tree's own values of a kind, or a few given ones. */
export type SuggestFrom = SuggestKind | readonly string[]

/**
 * Suggestion-list behaviour for any text input. Opens only once the user types (a
 * pre-filled field stays quiet) — given values, being few, already show in an empty
 * field. ↑/↓ move, Enter/Tab take the highlighted one, Esc closes just the list, not
 * the dialog around it.
 */
export function useSuggestList({
  from,
  query,
  exclude,
  onPick,
  limit = 8
}: {
  from: SuggestFrom
  query: string
  exclude?: readonly string[]
  onPick: (value: string) => void
  limit?: number
}): SuggestListState {
  const people = useAppStore((s) => s.people)
  const families = useAppStore((s) => s.families)
  const aliases = useAppStore((s) => s.aliases)
  const occupations = useAppStore((s) => s.occupations)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const excludeKey = exclude?.join('\u0000') ?? ''
  const empty = !query.trim()

  const items = useMemo(() => {
    if (!open) return []
    if (typeof from !== 'string')
      return empty ? tally(from.slice(0, MOST_AT_ONCE)) : matchSuggestions(tally(from), query, { limit, exclude })
    if (empty) return []
    return matchSuggestions(suggestionEntries(from, { people, families, aliases, occupations }), query, {
      limit,
      exclude
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query, empty, from, people, families, aliases, occupations, limit, excludeKey])

  useEffect(() => setActive(-1), [query])

  const visible = open && items.length > 0

  // Radix dialogs close on Escape from a document-level CAPTURE listener; a
  // window-level capture listener runs first, so Esc can close only the list.
  useEffect(() => {
    if (!visible) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      e.preventDefault()
      setOpen(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [visible])

  const pick = (value: string): void => {
    setOpen(false)
    setActive(-1)
    onPick(value)
  }

  const onKeyDown = (e: ReactKeyboardEvent): boolean => {
    if (e.key === 'ArrowDown') {
      if (empty && typeof from === 'string') return false
      e.preventDefault()
      if (!open) {
        setOpen(true)
        return true
      }
      if (items.length) setActive((a) => (a + 1) % items.length)
      return true
    }
    if (e.key === 'ArrowUp' && visible) {
      e.preventDefault()
      setActive((a) => (a <= 0 ? items.length - 1 : a - 1))
      return true
    }
    if ((e.key === 'Enter' || e.key === 'Tab') && visible && active >= 0 && items[active]) {
      e.preventDefault()
      pick(items[active].value)
      return true
    }
    return false
  }

  return {
    open: visible,
    items,
    active,
    setActive,
    show: () => setOpen(true),
    hide: () => {
      setOpen(false)
      setActive(-1)
    },
    pick,
    onKeyDown
  }
}

/** The dropdown itself — place it inside a `relative` box under the input. */
export function SuggestList({ list, className }: { list: SuggestListState; className?: string }): JSX.Element {
  return (
    <DropList open={list.open} role="listbox" data-testid="suggest-list" className={className}>
      {list.items.map((it, i) => (
        <DropListItem
          key={it.value}
          active={i === list.active}
          onMouseEnter={() => list.setActive(i)}
          onClick={() => list.pick(it.value)}
        >
          <span className="min-w-0 flex-1 truncate">{it.value}</span>
          {it.count > 1 && (
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{it.count}×</span>
          )}
        </DropListItem>
      ))}
    </DropList>
  )
}

type SuggestInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string
  onValueChange: (value: string) => void
  from: SuggestFrom
  /** Complete only the LAST word ("János Ist…" → "János István") — for fields
   *  holding several given names. */
  lastWord?: boolean
  /** Inside the field, on its left. */
  icon?: LucideIcon
  /** Classes for the box around the field (its width). */
  wrapperClassName?: string
}

/** A text input that suggests values as you type; anything else may be written, too. */
export function SuggestInput({
  value,
  onValueChange,
  from,
  lastWord = false,
  icon: Icon,
  wrapperClassName,
  className,
  onKeyDown,
  onFocus,
  onBlur,
  ...rest
}: SuggestInputProps): JSX.Element {
  const { head, tail } = lastWord ? splitLastWord(value) : { head: '', tail: value }
  const others = lastWord ? head.split(/\s+/).filter(Boolean) : undefined
  const list = useSuggestList({
    from,
    query: tail,
    exclude: others,
    onPick: (v) => onValueChange(head + v)
  })
  return (
    <div className={cn('relative', wrapperClassName)}>
      {Icon && (
        <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      )}
      <Input
        {...rest}
        className={cn(Icon && 'pl-9', className)}
        value={value}
        autoComplete="off"
        onChange={(e) => {
          onValueChange(e.target.value)
          list.show()
        }}
        onKeyDown={(e) => {
          if (list.onKeyDown(e)) return
          onKeyDown?.(e)
        }}
        onFocus={(e) => {
          if (typeof from !== 'string' && !value) list.show()
          onFocus?.(e)
        }}
        onBlur={(e) => {
          list.hide()
          onBlur?.(e)
        }}
      />
      <SuggestList list={list} />
    </div>
  )
}
