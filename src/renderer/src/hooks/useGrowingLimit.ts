import { useEffect, useRef, useState, type RefObject } from 'react'

/**
 * How many rows of a long list to draw: a tree with thousands of people must not
 * mount thousands of portraits at once. Grows by `page` whenever the element
 * holding `sentinelRef`, placed after the last row, comes near the view.
 *
 * With another `resetKey` (another filter, another order) it starts over, and so
 * does the scrolling of `scrollerRef`. Build the key from what was asked for, not
 * from the rows: editing somebody must not throw the reader back to the top.
 */
export function useGrowingLimit(
  total: number,
  resetKey: unknown,
  page = 120
): { limit: number; sentinelRef: RefObject<HTMLDivElement>; scrollerRef: RefObject<HTMLDivElement> } {
  const [limit, setLimit] = useState(page)
  const scrollerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setLimit(page)
    scrollerRef.current?.scrollTo(0, 0)
  }, [resetKey, page])
  const sentinelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || limit >= total) return
    const io = new IntersectionObserver(
      (es) => es[0]?.isIntersecting && setLimit((l) => Math.min(l + page, total)),
      { rootMargin: '800px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [limit, total, page])
  return { limit, sentinelRef, scrollerRef }
}
