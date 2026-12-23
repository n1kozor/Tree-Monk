import {
  Calendar,
  ClipboardList,
  Code2,
  Filter,
  Frame,
  GitMerge,
  HeartHandshake,
  History,
  Images,
  LayoutDashboard,
  ListChecks,
  MapPin,
  Network,
  Puzzle,
  Route,
  Search,
  Settings,
  ShieldAlert,
  User,
  Users,
  type LucideIcon
} from 'lucide-react'
import type { View } from '@/store/useAppStore'

/**
 * Every page's icon and name — ONE place, so the sidebar, the command palette
 * and each page's own header always show the same picture and the same words.
 */
export interface ViewMeta {
  icon: LucideIcon
  /** i18n key of the page's name. */
  labelKey: string
}

export const VIEW_META: Record<View, ViewMeta> = {
  board: { icon: Search, labelKey: 'nav.board' },
  dashboard: { icon: LayoutDashboard, labelKey: 'nav.dashboard' },
  tree: { icon: Network, labelKey: 'nav.tree' },
  templates: { icon: Frame, labelKey: 'nav.templates' },
  map: { icon: MapPin, labelKey: 'nav.map' },
  people: { icon: Users, labelKey: 'nav.people' },
  families: { icon: HeartHandshake, labelKey: 'nav.families' },
  documents: { icon: Images, labelKey: 'nav.documents' },
  issues: { icon: ShieldAlert, labelKey: 'nav.issues' },
  query: { icon: Filter, labelKey: 'nav.query' },
  kinship: { icon: Route, labelKey: 'nav.kinship' },
  collapse: { icon: GitMerge, labelKey: 'nav.collapse' },
  research: { icon: ClipboardList, labelKey: 'nav.research' },
  todos: { icon: ListChecks, labelKey: 'nav.todos' },
  calendar: { icon: Calendar, labelKey: 'nav.calendar' },
  audit: { icon: History, labelKey: 'nav.audit' },
  profile: { icon: User, labelKey: 'nav.people' },
  settings: { icon: Settings, labelKey: 'nav.settings' },
  plugin: { icon: Puzzle, labelKey: 'plugins.title' },
  plugins: { icon: Puzzle, labelKey: 'plugins.title' },
  pluginGuide: { icon: Code2, labelKey: 'plugins.menuGuide' }
}

/** The sidebar's main list, in groups of what belongs together. Plugins and settings
 *  stand at the bottom of the bar. */
export const NAV_GROUPS: readonly { labelKey: string; views: readonly View[] }[] = [
  { labelKey: 'nav.group.family', views: ['dashboard', 'tree', 'people', 'families', 'documents'] },
  { labelKey: 'nav.group.views', views: ['templates', 'map', 'calendar'] },
  { labelKey: 'nav.group.analysis', views: ['issues', 'query', 'kinship', 'collapse'] },
  { labelKey: 'nav.group.work', views: ['board', 'research', 'todos', 'audit'] }
]

export const NAV_VIEWS: readonly View[] = NAV_GROUPS.flatMap((g) => g.views)
