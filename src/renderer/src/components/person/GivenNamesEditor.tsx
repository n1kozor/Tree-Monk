import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { SuggestList, useSuggestList } from '@/components/common/SuggestInput'
import { cn } from '@/lib/utils'

const wordsOf = (text: string): string[] => text.trim().split(/\s+/).filter(Boolean)

/** A field that is only as wide as what is typed into it. */
const wide = (text: string, least = 0): { width: string } => ({
  width: `calc(${Math.max(text.length, least)}ch + 1rem)`
})

/**
 * Given names one by one: a space or Enter ends a name, a click changes it, dragging
 * puts them into another order. Stored is what always was, the names with spaces
 * between them. Names the tree has are suggested.
 */
export function GivenNamesEditor({
  value,
  onCommit
}: {
  value: string
  onCommit: (names: string) => void
}): JSX.Element {
  const { t } = useTranslation()
  const names = wordsOf(value)
  const [draft, setDraft] = useState('')
  const [dragged, setDragged] = useState<number | null>(null)
  const [edited, setEdited] = useState<number | null>(null)
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  // Enter, a suggestion and leaving the field all end the editing; the blur that
  // follows the first two must not do it once more.
  const editing = useRef<number | null>(null)
  // What was stored from here comes back as `value`, and must not take away what is
  // being typed. A name changed elsewhere does.
  const stored = useRef(value.trim())

  const edit = (i: number | null): void => {
    editing.current = i
    setEdited(i)
    if (i !== null) setText(names[i])
  }
  useEffect(() => {
    if (value.trim() === stored.current) return
    stored.current = value.trim()
    setDraft('')
    edit(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  const commit = (next: readonly string[]): void => {
    stored.current = next.join(' ')
    onCommit(stored.current)
  }
  const add = (typed = draft): void => {
    const more = wordsOf(typed)
    setDraft('')
    if (more.length) commit([...names, ...more])
  }
  const finish = (typed = text): void => {
    const i = editing.current
    if (i === null) return
    edit(null)
    const next = names.flatMap((name, at) => (at === i ? wordsOf(typed) : name))
    if (next.join(' ') !== names.join(' ')) commit(next)
  }
  const drop = (to: number): void => {
    if (dragged === null || dragged === to) return
    const next = names.filter((_, at) => at !== dragged)
    next.splice(to, 0, names[dragged])
    commit(next)
  }

  const forDraft = useSuggestList({ from: 'given', query: draft, exclude: names, onPick: add })
  const forEdited = useSuggestList({
    from: 'given',
    query: text,
    exclude: names.filter((_, at) => at !== edited),
    onPick: finish
  })

  const onDraftKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (forDraft.onKeyDown(e)) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      add()
    } else if (e.key === 'Backspace' && !draft && names.length) {
      // Takes the last name back into the field.
      e.preventDefault()
      setDraft(names[names.length - 1])
      commit(names.slice(0, -1))
    }
  }
  const onEditedKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (forEdited.onKeyDown(e)) return
    if (e.key === 'Enter') {
      e.preventDefault()
      finish()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      edit(null)
    }
  }

  const several = names.length > 1
  return (
    <div
      onClick={() => input.current?.focus()}
      title={t('person.givenNamesHint')}
      className="relative flex min-h-9 w-full cursor-text flex-wrap items-center gap-1 rounded-xl border border-border bg-card px-1.5 py-1 text-sm transition-colors focus-within:border-ring/60 focus-within:ring-2 focus-within:ring-ring/40 hover:border-foreground/25"
    >
      {names.map((name, i) =>
        edited === i ? (
          <input
            key={`edited-${i}`}
            autoFocus
            aria-label={t('person.givenName')}
            value={text}
            data-testid="given-chip-edit"
            onFocus={(e) => e.currentTarget.select()}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              setText(e.target.value)
              forEdited.show()
            }}
            onKeyDown={onEditedKey}
            onBlur={() => {
              forEdited.hide()
              finish()
            }}
            style={wide(text, 3)}
            className="h-[26px] rounded-lg bg-secondary px-2 text-[13px] outline-none"
          />
        ) : (
          <span
            key={`${name}-${i}`}
            draggable={several}
            onDragStart={() => setDragged(i)}
            onDragEnd={() => setDragged(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              drop(i)
            }}
            onClick={(e) => {
              e.stopPropagation()
              edit(i)
            }}
            data-testid="given-chip"
            title={t(several ? 'person.givenChipEditDrag' : 'person.givenChipEdit')}
            className={cn(
              'flex h-[26px] cursor-pointer items-center gap-1 rounded-lg bg-secondary pl-2 pr-1 text-[13px] transition-colors hover:bg-accent',
              dragged === i && 'opacity-50'
            )}
          >
            {several && <span className="text-[11px] tabular-nums text-muted-foreground">{i + 1}.</span>}
            <button type="button" className="rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {name}
            </button>
            <button
              type="button"
              tabIndex={-1}
              title={t('common.delete')}
              onClick={(e) => {
                e.stopPropagation()
                commit(names.filter((_, at) => at !== i))
              }}
              className="rounded p-0.5 text-muted-foreground hover:text-destructive"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        )
      )}
      <input
        ref={input}
        aria-label={t('person.givenName')}
        value={draft}
        autoComplete="off"
        onChange={(e) => {
          setDraft(e.target.value)
          forDraft.show()
        }}
        onKeyDown={onDraftKey}
        onBlur={() => {
          forDraft.hide()
          add()
        }}
        style={wide(draft)}
        className="h-[26px] max-w-full grow bg-transparent px-1.5 outline-none"
      />
      <SuggestList list={edited === null ? forDraft : forEdited} />
    </div>
  )
}
