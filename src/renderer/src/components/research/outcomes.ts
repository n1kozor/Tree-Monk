import { CircleCheck, CircleHelp, CircleX, type LucideIcon } from 'lucide-react'
import type { ResearchResult } from '@shared/types'
import type { Tone } from '@/components/ui/icon-tile'

export const OUTCOMES: Record<ResearchResult, { icon: LucideIcon; tone: Tone }> = {
  positive: { icon: CircleCheck, tone: 'brand' },
  negative: { icon: CircleX, tone: 'danger' },
  inconclusive: { icon: CircleHelp, tone: 'time' }
}

export const OUTCOME_KINDS = Object.keys(OUTCOMES) as ResearchResult[]
