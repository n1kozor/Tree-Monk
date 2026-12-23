import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/i18n'
import { Dialog, DialogContent, DialogHeader, FadeOut } from '../dialog'

let saved: string[]
let root: Root

/** Keeps what is typed in it, as every form does. */
function NoteDialog({ note, onClose }: { note: string; onClose: () => void }): JSX.Element {
  const [text] = useState(note)
  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent hideClose>
        <DialogHeader title={text} />
        <button
          onClick={() => {
            saved.push(text)
            onClose()
          }}
        >
          Save
        </button>
      </DialogContent>
    </Dialog>
  )
}

let edit: (note: string | null) => void
function Notes(): JSX.Element {
  const [note, setNote] = useState<string | null>(null)
  edit = setNote
  return <FadeOut>{note && <NoteDialog note={note} onClose={() => setNote(null)} />}</FadeOut>
}

const dialogs = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role=dialog]')]
const click = (): void => act(() => dialogs()[0].querySelector('button')!.click())
const wait = (ms: number): void => act(() => void vi.advanceTimersByTime(ms))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // jsdom runs no animations. As long as one is named, Radix waits for the end of it.
  vi.spyOn(window, 'getComputedStyle').mockImplementation(
    (element) => ({ animationName: (element as HTMLElement).dataset?.state, display: 'grid' }) as CSSStyleDeclaration
  )
  vi.useFakeTimers()
  saved = []
  root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(<Notes />))
})

afterEach(() => {
  act(() => root.unmount())
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('FadeOut', () => {
  it('keeps a closed dialog as it was until it has faded out', () => {
    act(() => edit('first'))
    expect(dialogs()[0].dataset.state).toBe('open')

    act(() => edit(null))
    expect(dialogs()[0].dataset.state).toBe('closed')
    expect(dialogs()[0].textContent).toContain('first')

    wait(200)
    expect(dialogs()).toHaveLength(0)
  })

  it('saves once, however often the button is clicked', () => {
    act(() => edit('first'))
    click()
    click()
    expect(saved).toEqual(['first'])
  })

  it('starts anew with the next one, even while the last one fades out', () => {
    act(() => edit('first'))
    act(() => edit(null))
    wait(50)
    act(() => edit('second'))
    expect(dialogs()).toHaveLength(1)
    expect(dialogs()[0].textContent).toContain('second')

    wait(1000)
    expect(dialogs()[0].dataset.state).toBe('open')
    click()
    expect(saved).toEqual(['second'])
  })
})
