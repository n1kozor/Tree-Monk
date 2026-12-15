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
  Sparkles,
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
  changelog: { icon: Sparkles, labelKey: 'nav.changelog' },
  profile: { icon: User, labelKey: 'nav.people' },
  settings: { icon: Settings, labelKey: 'nav.settings' },
  plugin: { icon: Puzzle, labelKey: 'plugins.title' },
  plugins: { icon: Puzzle, labelKey: 'plugins.title' },
  pluginGuide: { icon: Code2, labelKey: 'plugins.menuGuide' }
}

/** The sidebar's main list, top to bottom. ("What's new" lives in Settings;
 *  plugins, accessibility and settings have their own controls lower down.) */
export const NAV_VIEWS: readonly View[] = [
  'board',
  'dashboard',
  'tree',
  'templates',
  'map',
  'people',
  'families',
  'documents',
  'issues',
  'query',
  'kinship',
  'collapse',
  'research',
  'todos',
  'calendar',
  'audit'
]
