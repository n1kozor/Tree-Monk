import { create } from 'zustand'

/**
 * Audio preferences — per machine (devices differ between computers), so they
 * live in localStorage, not in the tree's database.
 */
export interface VoicePrefs {
  /** Microphone deviceId; '' = the system default. */
  inputId: string
  /** Speaker deviceId; '' = the system default. */
  outputId: string
}

const KEY = 'tm.voice.prefs'
const DEFAULTS: VoicePrefs = {
  inputId: '',
  outputId: ''
}

function load(): VoicePrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<VoicePrefs>
    return {
      inputId: typeof raw.inputId === 'string' ? raw.inputId : DEFAULTS.inputId,
      outputId: typeof raw.outputId === 'string' ? raw.outputId : DEFAULTS.outputId
    }
  } catch {
    return { ...DEFAULTS }
  }
}

interface VoicePrefsStore extends VoicePrefs {
  update(patch: Partial<VoicePrefs>): void
}

export const useVoicePrefs = create<VoicePrefsStore>((set, get) => ({
  ...load(),
  update: (patch) => {
    set(patch)
    const { inputId, outputId } = get()
    try {
      localStorage.setItem(KEY, JSON.stringify({ inputId, outputId }))
    } catch {
      /* storage full / disabled — keep the in-memory value */
    }
  }
}))

/** Current prefs outside React (recorder, player). */
export const voicePrefs = (): VoicePrefs => useVoicePrefs.getState()
