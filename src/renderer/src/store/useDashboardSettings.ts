import { create } from 'zustand'
import type { DashboardScope } from '@/lib/dashboardScope'

/** Which slice of the tree the statistics cover — remembered between sessions. */
interface DashboardValues {
  scope: DashboardScope
  /** Also count the spouses who married into that slice. */
  spouses: boolean
}

interface DashboardSettings extends DashboardValues {
  set: (patch: Partial<DashboardValues>) => void
}

const KEY = 'treemonk.dashboard'
const DEFAULTS: DashboardValues = { scope: 'all', spouses: false }

// The switch for spouses was missing from the page between 1.5.3 and 2.0.1, while
// an older "on" stayed saved as `includeSpouses` and kept inflating the bloodline.
// Hence the new field name: that forgotten choice is not read any more.
function load(): DashboardValues {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<DashboardValues>
    return { scope: saved.scope ?? DEFAULTS.scope, spouses: saved.spouses ?? DEFAULTS.spouses }
  } catch {
    return DEFAULTS
  }
}

export const useDashboardSettings = create<DashboardSettings>((set, get) => ({
  ...load(),
  set: (patch) => {
    set(patch)
    const { scope, spouses } = get()
    localStorage.setItem(KEY, JSON.stringify({ scope, spouses }))
  }
}))
