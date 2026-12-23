import { FileImage, FileText, Globe, Group, HelpCircle, MapPin, StickyNote, UserPlus, type LucideIcon } from 'lucide-react'
import type { BoardNodeKind } from '@shared/types'

/** What can be put on a board: its sign in the toolbar, its colour there and on the small map. */
export const KINDS: Record<BoardNodeKind, { icon: LucideIcon; color: string }> = {
  person: { icon: UserPlus, color: '#14a394' },
  note: { icon: StickyNote, color: '#e0a008' },
  mystery: { icon: HelpCircle, color: '#64748b' },
  evidence: { icon: FileImage, color: '#0ea5e9' },
  document: { icon: FileText, color: '#0ea5e9' },
  link: { icon: Globe, color: '#3b82f6' },
  map: { icon: MapPin, color: '#059669' },
  zone: { icon: Group, color: '#6366f1' }
}
