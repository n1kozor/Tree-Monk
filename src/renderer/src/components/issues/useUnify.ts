import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { ValueKind } from '@shared/types'
import { useAppStore } from '@/store/useAppStore'
import { quoteList } from './issuesShared'

/** Gives fields back their old spelling, and says so. */
export function useUndoUnify(): (id: string) => Promise<void> {
  const { t } = useTranslation()
  const refreshAll = useAppStore((s) => s.refreshAll)
  return useCallback(
    async (id) => {
      const { restored, skipped } = await window.api.values.undo(id)
      toast.success(t('issues.history.undoDone', { count: restored }), {
        description: skipped ? t('issues.history.undoSkipped', { count: skipped }) : undefined
      })
      await refreshAll()
    },
    [refreshAll, t]
  )
}

/**
 * Writes one spelling over others everywhere in the tree. Every call is one entry of
 * the history; the message about it offers to take it back.
 */
export function useUnify(kind: ValueKind): (from: string[], to: string, onUndone?: () => void) => Promise<void> {
  const { t } = useTranslation()
  const refreshAll = useAppStore((s) => s.refreshAll)
  const undo = useUndoUnify()
  return useCallback(
    async (from, to, onUndone) => {
      const { changed, id } = await window.api.values.merge(kind, from, to)
      if (!changed) {
        toast.info(t('issues.cleanup.nothingChanged'))
        return
      }
      toast.success(t('issues.cleanup.mergedToast', { count: changed, target: to }), {
        description: `${quoteList(t, from)} → ${quoteList(t, [to])}`,
        duration: 10000,
        action: id ? { label: t('common.undo'), onClick: () => void undo(id).then(onUndone) } : undefined
      })
      await refreshAll()
    },
    [kind, refreshAll, undo, t]
  )
}
