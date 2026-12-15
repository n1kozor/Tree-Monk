import { create } from 'zustand'

/** Bumped whenever voice notes change, so every list showing them (profile page
 *  and side panel can show the same person at once) reloads. */
export const useVoiceNotesVersion = create<{ version: number }>(() => ({ version: 0 }))

export const bumpVoiceNotes = (): void => useVoiceNotesVersion.setState((s) => ({ version: s.version + 1 }))
