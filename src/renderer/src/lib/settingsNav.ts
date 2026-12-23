import { create } from 'zustand'
import { useAppStore } from '@/store/useAppStore'

export type SettingsSection = 'appearance' | 'data' | 'io' | 'audio' | 'api' | 'news' | 'help' | 'danger'

/** Which part of the settings is open. */
export const useSettingsSection = create<{
  section: SettingsSection
  setSection: (section: SettingsSection) => void
}>((set) => ({
  section: 'appearance',
  setSection: (section) => set({ section })
}))

/** Leads from anywhere to one part of the settings. */
export function openSettings(section: SettingsSection): void {
  useSettingsSection.setState({ section })
  useAppStore.getState().setView('settings')
}
