import { Baby, Church, Cross, Heart, Home, Shovel, Sparkles, type LucideIcon } from 'lucide-react'
import type { AtlasKind } from '@shared/types'

/**
 * The sign and the colour of what happens in a life, the same on every page. Real
 * colours, because the map's canvas cannot read the theme's variables.
 */
export const EVENTS: Record<AtlasKind, { icon: LucideIcon; color: string }> = {
  birth: { icon: Baby, color: '#10b981' },
  christening: { icon: Church, color: '#0ea5e9' },
  marriage: { icon: Heart, color: '#f43f5e' },
  residence: { icon: Home, color: '#f59e0b' },
  death: { icon: Cross, color: '#64748b' },
  burial: { icon: Shovel, color: '#8b5cf6' },
  other: { icon: Sparkles, color: '#14b8a6' }
}

export const EVENT_KINDS = Object.keys(EVENTS) as AtlasKind[]
