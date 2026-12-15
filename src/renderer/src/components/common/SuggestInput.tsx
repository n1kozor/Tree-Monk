import { useEffect, useMemo, useState } from 'react'
import type { InputHTMLAttributes, KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import {
  matchSuggestions,
  splitLastWord,
  suggestionEntries,
  type SuggestEntry,
  type SuggestKind
} from '@/lib/suggestions'

// Occupation titles are not kept in the store — fetched on demand, shared by
// every occupation field, refreshed whenever one mounts (a title just added
// elsewhere shows up next time).
let occupationTitles: string[] = []

function useOccupationTitles(enabled: boolean): string[] {
  const [titles, setTitles] = useState(occupationTitles)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    window.api.occupations
      .all()
      .then((rows) => {
        occupationTitles = rows.map((o) => o.title)
        if (alive) setTitles(occupationTitles)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [enabled])
  return titles
}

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

/**
 * Suggestion-list behaviour for any text input: matches what is typed against
 * the open tree's own values. Opens only once the user types (a pre-filled
 * field stays quiet), ↑/↓ move, Enter/Tab take the highlighted one, Esc closes
 * just the list — not the dialog around it.
 */
export function useSuggestList({
  kind,
  query,
  exclude,
  onPick,
  limit = 8
}: {
  kind: SuggestKind
  query: string
  exclude?: readonly string[]
  onPick: (value: string) => void
  limit?: number
}): SuggestListState {
  const people = useAppStore((s) => s.people)
  const families = useAppStore((s) => s.families)
  const aliases = useAppStore((s) => s.aliases)
  const occupations = useOccupationTitles(kind === 'occupation')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const excludeKey = exclude?.join('\u0000') ?? ''

  const items = useMemo(() => {
    if (!open || !query.trim()) return []
    const entries = suggestionEntries(kind, { people, families, aliases, occupations })
    return matchSuggestions(entries, query, { limit, exclude })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query, kind, people, families, aliases, occupations, limit, excludeKey])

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
      if (!query.trim()) return false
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
export function SuggestList({ list, className }: { list: SuggestListState; className?: string }): JSX.Element | null {
  if (!list.open) return null
  return (
    <div
      role="listbox"
      data-testid="suggest-list"
      className={cn(
        'glass-strong absolute left-0 right-0 top-full z-50 mt-1 max-h-64 min-w-[10rem] overflow-y-auto rounded-2xl p-1',
        className
      )}
    >
      {list.items.map((it, i) => (
        <button
          key={it.value}
          type="button"
          role="option"
          aria-selected={i === list.active}
          tabIndex={-1}
          // Keep the focus in the field: the click must land before any blur logic.
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => list.setActive(i)}
          onClick={() => list.pick(it.value)}
          className={cn(
            'flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-xs',
            i === list.active ? 'bg-accent text-accent-foreground' : 'hover:bg-accent'
          )}
        >
          <span className="min-w-0 flex-1 truncate">{it.value}</span>
          {it.count > 1 && (
            <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">{it.count}×</span>
          )}
        </button>
      ))}
    </div>
  )
}

type SuggestInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string
  onValueChange: (value: string) => void
  kind: SuggestKind
  /** Complete only the LAST word ("János Ist…" → "János István") — for fields
   *  holding several given names. */
  lastWord?: boolean
  /** Classes for the wrapper (width / flex sizing that used to sit on the input). */
  wrapperClassName?: string
}

/** A text input that suggests values already used in the open tree as you type. */
export function SuggestInput({
  value,
  onValueChange,
  kind,
  lastWord = false,
  wrapperClassName,
  onKeyDown,
  onBlur,
  ...rest
}: SuggestInputProps): JSX.Element {
  const { head, tail } = lastWord ? splitLastWord(value) : { head: '', tail: value }
  const others = lastWord ? head.split(/\s+/).filter(Boolean) : undefined
  const list = useSuggestList({
    kind,
    query: tail,
    exclude: others,
    onPick: (v) => onValueChange(head + v)
  })
  return (
    <div className={cn('relative', wrapperClassName)}>
      <Input
        {...rest}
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
        onBlur={(e) => {
          list.hide()
          onBlur?.(e)
        }}
      />
      <SuggestList list={list} />
    </div>
  )
}
