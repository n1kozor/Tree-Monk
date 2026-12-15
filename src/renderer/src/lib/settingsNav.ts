import { create } from 'zustand'

/**
 * Lets another screen open Settings on a given section (e.g. a voice note's
 * "sound settings" button). Settings reads the request when it renders and
 * clears it once applied — works whether Settings is freshly opened or already
 * on screen (and survives React's double-invoked initializers in dev).
 */
export const useSettingsNav = create<{ section: string | null }>(() => ({ section: null }))

export function requestSettingsSection(id: string): void {
  useSettingsNav.setState({ section: id })
}

export const peekSettingsSection = (): string | null => useSettingsNav.getState().section

export function clearSettingsSection(): void {
  useSettingsNav.setState({ section: null })
}
