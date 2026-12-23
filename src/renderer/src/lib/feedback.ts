import type { TFunction } from 'i18next'
import { toast } from 'sonner'

const ADDRESS = 'barkattila@gmail.com'

/**
 * Feedback goes straight to the developer's inbox — no third-party form. A mailto only
 * works with a mail program installed: on a machine that uses webmail the system offers
 * a chooser with nothing in it. So the address goes to the clipboard as well, and the
 * message says so.
 */
export function writeToDeveloper(t: TFunction): void {
  void window.api.app.openExternal(`mailto:${ADDRESS}?subject=TreeMonk`)
  void navigator.clipboard
    .writeText(ADDRESS)
    .then(() => toast.success(t('feedback.copied'), { description: ADDRESS }))
    .catch(() => undefined)
}
