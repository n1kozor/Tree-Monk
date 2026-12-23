import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useAppStore } from '@/store/useAppStore'
import { useIssues } from '@/store/useIssues'

/** A few edits in a row are scanned once, this long after the last of them. */
const SETTLED = 800

/**
 * Scans the tree again after every change to it. On a big tree that occupies the
 * main process for a moment, so it waits until the window has nothing else to do,
 * and during a FamilySearch import until the end of it. Mounted once, by <App>.
 */
export function useIssueScans(): void {
  const language = useTranslation().i18n.language
  const people = useAppStore((s) => s.people)
  const families = useAppStore((s) => s.families)
  const busy = useAppStore((s) => s.loading || !!s.fsImport?.running)
  const scan = useIssues((s) => s.scan)

  useEffect(() => {
    if (busy) return
    let idle = 0
    const settled = setTimeout(() => {
      idle = window.requestIdleCallback(() => void scan(language), { timeout: 5000 })
    }, SETTLED)
    return () => {
      clearTimeout(settled)
      window.cancelIdleCallback(idle)
    }
  }, [people, families, busy, language, scan])
}
