import { toast } from 'sonner'
import i18n from '@/i18n'

/** What can be taken back is done without asking; the message offers the way back. */
export function toastUndo(message: string, undo: () => unknown): void {
  toast(message, { duration: 8000, action: { label: i18n.t('common.undo'), onClick: () => void undo() } })
}
