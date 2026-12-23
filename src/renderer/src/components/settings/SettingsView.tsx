import {
  ArrowLeftRight,
  Database,
  LifeBuoy,
  Mic,
  Palette,
  Plug,
  Sparkles,
  TriangleAlert,
  type LucideIcon
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NavRow } from '@/components/layout/NavRow'
import { Page, PageBody, PageHeader } from '@/components/layout/Page'
import { AudioSettings } from '@/components/voice/AudioSettings'
import { isWeb } from '@/lib/demo'
import { useSettingsSection, type SettingsSection } from '@/lib/settingsNav'
import { ApiServerSettings } from './ApiServerSettings'
import { AppearanceSettings } from './AppearanceSettings'
import { DangerSettings } from './DangerSettings'
import { DataSettings } from './DataSettings'
import { HelpSettings } from './HelpSettings'
import { NewsSettings } from './NewsSettings'
import { TransferSettings } from './TransferSettings'

interface Section {
  id: SettingsSection
  icon: LucideIcon
  labelKey: string
  Content: () => JSX.Element | null
  /** Left out in the browser version, which has no part in it. */
  desktop?: true
}

const SECTIONS: readonly Section[] = [
  { id: 'appearance', icon: Palette, labelKey: 'settings.sectionAppearance', Content: AppearanceSettings },
  { id: 'data', icon: Database, labelKey: 'settings.sectionData', Content: DataSettings },
  { id: 'io', icon: ArrowLeftRight, labelKey: 'settings.sectionImportExport', Content: TransferSettings },
  { id: 'audio', icon: Mic, labelKey: 'voice.sectionTitle', Content: AudioSettings },
  { id: 'api', icon: Plug, labelKey: 'settings.sectionApi', Content: ApiServerSettings, desktop: true },
  { id: 'news', icon: Sparkles, labelKey: 'nav.changelog', Content: NewsSettings, desktop: true },
  { id: 'help', icon: LifeBuoy, labelKey: 'settings.sectionHelp', Content: HelpSettings },
  { id: 'danger', icon: TriangleAlert, labelKey: 'settings.sectionDanger', Content: DangerSettings }
]

export function SettingsView(): JSX.Element {
  const { t } = useTranslation()
  const { section, setSection } = useSettingsSection()
  const sections = isWeb() ? SECTIONS.filter((s) => !s.desktop) : SECTIONS
  const { id: open, Content } = sections.find((s) => s.id === section) ?? sections[0]
  return (
    <Page>
      <PageHeader view="settings" subtitle={t('settings.subtitle')} />
      <PageBody className="flex items-start gap-6">
        <nav aria-label={t('settings.sectionTitle')} className="sticky top-5 flex w-52 shrink-0 flex-col gap-0.5 xl:w-56">
          {sections.map(({ id, icon, labelKey }) => (
            <NavRow
              key={id}
              icon={icon}
              label={t(labelKey)}
              collapsed={false}
              active={id === open}
              onClick={() => setSection(id)}
              data-testid={`settings-${id}`}
            />
          ))}
        </nav>
        <div className="min-w-0 max-w-4xl flex-1 space-y-4">
          <Content />
        </div>
      </PageBody>
    </Page>
  )
}
