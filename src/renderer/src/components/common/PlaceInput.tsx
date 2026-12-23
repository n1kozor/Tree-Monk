import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, MapPin, Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { DropList, DropListItem } from '@/components/ui/popover'
import { SuggestList, useSuggestList } from '@/components/common/SuggestInput'
import { isWeb } from '@/lib/demo'
import { cn } from '@/lib/utils'
import type { GeoResult } from '@shared/types'

/**
 * A place text field backed by Nominatim — POLICY-CONFORM: typing never sends
 * a request (Nominatim's usage policy forbids as-you-type autocomplete). ONE
 * lookup runs when the user presses Enter or leaves the field after editing;
 * the suggestions then pop up and stay clickable even though the field lost
 * focus. Picking a suggestion stores the canonical name AND persists its
 * lat/lon into the gazetteer (for the map).
 *
 * While typing, the places ALREADY in the tree are suggested (local, no
 * request) — so the same village is spelled the same way everywhere. That is
 * all there is in the browser version, which asks no server.
 */
export function PlaceInput({
  value,
  onChange,
  onCommit,
  placeholder,
  label,
  className
}: {
  value: string
  onChange: (value: string) => void
  onCommit?: () => void
  placeholder?: string
  /** Its name, where none is written over it. */
  label?: string
  className?: string
}): JSX.Element {
  const { t } = useTranslation()
  const [results, setResults] = useState<GeoResult[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState(value)
  /** True once the user actually edited the text (external sync resets it) —
   *  tabbing through untouched fields must not fire lookups. */
  const dirtyRef = useRef(false)
  /** The last string we looked up — never repeat the identical request. */
  const lastSearchedRef = useRef('')
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setQuery(value)
    dirtyRef.current = false
  }, [value])

  // The dropdown can outlive the input's focus (blur-triggered search), so
  // close it on any click outside the component.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const runSearch = async (q: string): Promise<void> => {
    const trimmed = q.trim()
    if (isWeb() || trimmed.length < 3 || trimmed === lastSearchedRef.current) return
    lastSearchedRef.current = trimmed
    setLoading(true)
    const r = await window.api.geo.search(trimmed).catch(() => [])
    setLoading(false)
    setResults(r)
    setOpen(r.length > 0)
  }

  // Places already used in the tree — picking one is final (it is known; the
  // background geocoder takes care of its coordinates), so no lookup follows.
  const local = useSuggestList({
    from: 'place',
    query,
    onPick: (name) => {
      setQuery(name)
      onChange(name)
      dirtyRef.current = false
      lastSearchedRef.current = name.trim()
      setOpen(false)
      onCommit?.()
    }
  })

  const pick = (r: GeoResult): void => {
    setQuery(r.name)
    onChange(r.name)
    dirtyRef.current = false
    // Picking IS the resolution — leaving the field must not look it up again.
    lastSearchedRef.current = r.name.trim()
    setOpen(false)
    setResults([])
    window.api.geo.savePlace(r)
    onCommit?.()
  }

  return (
    <div className="relative" ref={rootRef}>
      <Input
        value={query}
        placeholder={placeholder}
        aria-label={label}
        title={isWeb() ? undefined : t('geo.searchHint')}
        className={cn(!isWeb() && 'pr-9', className)}
        autoComplete="off"
        onChange={(e) => {
          setQuery(e.target.value)
          onChange(e.target.value)
          dirtyRef.current = true
          setOpen(false)
          local.show()
        }}
        onKeyDown={(e) => {
          if (!open && local.onKeyDown(e)) return
          if (e.key === 'Enter') {
            e.preventDefault()
            local.hide()
            void runSearch(query)
          } else if (e.key === 'Escape') {
            setOpen(false)
          }
        }}
        onFocus={() => {
          if (results.length) setOpen(true)
        }}
        onBlur={() => {
          local.hide()
          // Delay so a suggestion click registers first.
          setTimeout(() => {
            onCommit?.()
            // The policy-conform lookup: fires on LEAVING the field, and only
            // when the user actually changed the text.
            if (dirtyRef.current) void runSearch(query)
          }, 150)
        }}
      />
      {/* Clickable lookup trigger (besides Enter / leaving the field). */}
      {!isWeb() && (
        <button
          type="button"
          title={t('geo.searchBtn')}
          aria-label={t('geo.searchBtn')}
          disabled={loading}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            local.hide()
            void runSearch(query)
          }}
          className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-primary"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
        </button>
      )}
      <SuggestList list={open ? { ...local, open: false } : local} />
      <DropList open={open && results.length > 0} role="listbox">
        {results.map((r, i) => (
          <DropListItem key={i} onClick={() => pick(r)} className="items-start">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="line-clamp-2">{r.name}</span>
          </DropListItem>
        ))}
      </DropList>
    </div>
  )
}
