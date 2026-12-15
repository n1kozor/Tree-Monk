import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { SuggestList, useSuggestList } from '@/components/common/SuggestInput'

/**
 * Structured editor for MULTIPLE given names on top of the existing
 * space-separated `givenName` string — so storage, search and GEDCOM stay
 * exactly as they were. Each name is a numbered chip: type + space/Enter adds
 * the next one, click a chip to edit it in place, drag a chip onto another to
 * reorder, ✕ removes. Typing suggests the given names already in the tree.
 */
export function GivenNamesEditor({
  value,
  onCommit,
  className
}: {
  /** The stored space-separated given names. */
  value: string
  /** Called with the new space-separated string whenever the list changes. */
  onCommit: (next: string) => void
  className?: string
}): JSX.Element {
  const { t } = useTranslation()
  const names = value.trim() ? value.trim().split(/\s+/) : []
  const [draft, setDraft] = useState('')
  const [dragIdx, setDragIdx] = useState<number | null>(null)
  /** The chip being edited in place, and its text. */
  const [editIdx, setEditIdx] = useState<number | null>(null)
  const [editText, setEditText] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  // The value we just wrote ourselves — so the value-change effect can tell an
  // OWN commit (keep the draft) from an EXTERNAL change / person switch (clear it).
  const justCommitted = useRef<string | null>(null)
  // Esc cancels an in-place edit; the blur that follows must not save it.
  const cancelEdit = useRef(false)
  // Mirrors editIdx for handlers that may run from a stale render (the blur that
  // follows Enter or a picked suggestion must not save the edit a second time).
  const editing = useRef<number | null>(null)
  const setEditing = (i: number | null): void => {
    editing.current = i
    setEditIdx(i)
  }

  // A person switch mid-typing must not leak the draft to the next person — but
  // our own commits (e.g. Backspace pulling the last chip back for editing) echo
  // back through `value` and must NOT wipe the draft we just set.
  useEffect(() => {
    if (justCommitted.current !== null && value.trim() === justCommitted.current) {
      justCommitted.current = null
      return
    }
    setDraft('')
    setEditing(null)
  }, [value])

  const commit = (arr: string[]): void => {
    const next = arr.filter(Boolean).join(' ')
    justCommitted.current = next.trim()
    onCommit(next)
  }

  const addDraft = (): void => {
    const parts = draft.trim().split(/\s+/).filter(Boolean)
    if (parts.length === 0) return
    setDraft('')
    commit([...names, ...parts])
  }
  const remove = (i: number): void => commit(names.filter((_, x) => x !== i))
  const moveTo = (target: number): void => {
    if (dragIdx === null || dragIdx === target) return
    const next = [...names]
    const [moved] = next.splice(dragIdx, 1)
    next.splice(target, 0, moved)
    setDragIdx(null)
    commit(next)
  }

  const startEdit = (i: number): void => {
    cancelEdit.current = false
    setEditing(i)
    setEditText(names[i])
  }
  /** Saves the in-place edit: emptied → the name is removed, "Anna Mária" → two chips. */
  const finishEdit = (text = editText): void => {
    const i = editing.current
    if (i === null) return
    setEditing(null)
    if (cancelEdit.current) {
      cancelEdit.current = false
      return
    }
    const parts = text.trim().split(/\s+/).filter(Boolean)
    if (parts.length === 1 && parts[0] === names[i]) return
    const next = [...names]
    next.splice(i, 1, ...parts)
    commit(next)
  }

  const draftList = useSuggestList({
    kind: 'given',
    query: draft,
    exclude: names,
    onPick: (v) => {
      setDraft('')
      commit([...names, v])
    }
  })
  const editList = useSuggestList({
    kind: 'given',
    query: editText,
    exclude: names.filter((_, x) => x !== editIdx),
    onPick: (v) => finishEdit(v)
  })

  return (
    <div
      onClick={() => inputRef.current?.focus()}
      title={t('person.givenNamesHint')}
      className={cn(
        'relative flex min-h-9 w-full cursor-text flex-wrap items-center gap-1 rounded-lg border border-input bg-background px-1.5 py-1 focus-within:border-primary',
        className
      )}
    >
      {names.map((n, i) =>
        editIdx === i ? (
          <input
            key={`edit-${i}`}
            autoFocus
            value={editText}
            data-testid="given-chip-edit"
            onFocus={(e) => e.currentTarget.select()}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              setEditText(e.target.value)
              editList.show()
            }}
            onKeyDown={(e) => {
              if (editList.onKeyDown(e)) return
              if (e.key === 'Enter') {
                e.preventDefault()
                finishEdit()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                cancelEdit.current = true
                e.currentTarget.blur()
              }
            }}
            onBlur={() => {
              editList.hide()
              finishEdit()
            }}
            style={{ width: `${Math.max(editText.length, 3) + 2}ch` }}
            className="h-7 rounded-md border border-primary/60 bg-background px-1.5 text-sm outline-none"
          />
        ) : (
          <span
            key={`${n}-${i}`}
            draggable={names.length > 1}
            onDragStart={() => setDragIdx(i)}
            onDragEnd={() => setDragIdx(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              moveTo(i)
            }}
            onClick={(e) => {
              e.stopPropagation()
              startEdit(i)
            }}
            data-testid="given-chip"
            title={names.length > 1 ? t('person.givenChipEditDrag') : t('person.givenChipEdit')}
            className={cn(
              'flex cursor-pointer items-center gap-1 rounded-md border border-border/40 bg-secondary/60 py-0.5 pl-1.5 pr-0.5 text-sm hover:border-primary/50',
              names.length > 1 && 'active:cursor-grabbing',
              dragIdx === i && 'opacity-50'
            )}
          >
            {names.length > 1 && (
              <span className="text-[9px] font-semibold tabular-nums text-muted-foreground/70">{i + 1}.</span>
            )}
            {n}
            <button
              onClick={(e) => {
                e.stopPropagation()
                remove(i)
              }}
              tabIndex={-1}
              className="rounded-full p-0.5 text-muted-foreground hover:text-destructive"
              title={t('common.delete')}
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        )
      )}
      <input
        ref={inputRef}
        value={draft}
        autoComplete="off"
        onChange={(e) => {
          setDraft(e.target.value)
          draftList.show()
        }}
        onKeyDown={(e) => {
          if (draftList.onKeyDown(e)) return
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            addDraft()
          } else if (e.key === 'Backspace' && !draft && names.length > 0) {
            // Backspace on an empty input pulls the last chip back for editing.
            e.preventDefault()
            setDraft(names[names.length - 1])
            commit(names.slice(0, -1))
          }
        }}
        onBlur={() => {
          draftList.hide()
          addDraft()
        }}
        placeholder={names.length === 0 ? t('person.givenName') : ''}
        className="h-7 min-w-[72px] flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
      />
      <SuggestList list={editIdx !== null ? editList : draftList} />
    </div>
  )
}
