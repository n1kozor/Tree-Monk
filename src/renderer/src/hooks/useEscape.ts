import { useEffect, useRef, type MutableRefObject } from 'react'

/** What Escape would close, the one opened last at the end. */
const open: MutableRefObject<() => void>[] = []

function onKey(e: KeyboardEvent): void {
  // A window, a menu or a list of suggestions had use for it.
  if (e.key !== 'Escape' || e.defaultPrevented) return
  const field = document.activeElement
  // Who is typing wants to leave the field, not everything.
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.blur()
  else open.at(-1)?.current()
}

/** Escape closes it, once whatever was opened after it is closed. */
export function useEscape(close: () => void, isOpen = true): void {
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!isOpen) return
    if (!open.length) window.addEventListener('keydown', onKey)
    open.push(latest)
    return () => {
      open.splice(open.indexOf(latest), 1)
      if (!open.length) window.removeEventListener('keydown', onKey)
    }
  }, [isOpen])
}
