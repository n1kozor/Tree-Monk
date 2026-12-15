import type { TreeMonkApi } from '@shared/ipc'
import type { MicAccess, VoiceNoteSnapshot } from '@shared/types'
import { VoiceNotes } from '../main/db/voiceNotes'
import { deleteMediaFile, readMediaFile, writeMediaFile } from './storage'

/**
 * Voice notes for the browser build: the recordings live in the browser's own
 * storage (OPFS, IndexedDB fallback) — nothing is uploaded anywhere.
 */

type VoiceApi = TreeMonkApi['voice']

const EXT: Record<string, string> = { 'audio/webm': '.webm', 'audio/ogg': '.ogg', 'audio/mp4': '.m4a', 'audio/mpeg': '.mp3' }
const opfsName = (p: string): string | null => (p.startsWith('opfs:media/') ? p.slice('opfs:media/'.length) : null)

async function micAccess(): Promise<MicAccess> {
  try {
    const st = await navigator.permissions.query({ name: 'microphone' as PermissionName })
    return st.state === 'prompt' ? 'not-determined' : (st.state as MicAccess)
  } catch {
    return 'unknown'
  }
}

async function requestMic(): Promise<boolean> {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true })
    s.getTracks().forEach((t) => t.stop())
    return true
  } catch {
    return false
  }
}

async function readAudio(id: string): Promise<Uint8Array | null> {
  const p = VoiceNotes.filePath(id)
  const name = p ? opfsName(p) : null
  return name ? readMediaFile(name) : null
}

/* A deleted person's recordings: the browser has no trash folder, so their
 * bytes are held in memory for a while and "Undo" writes them back. */
const UNDO_KEEP_MS = 10 * 60 * 1000
const undoAudio = new Map<string, { name: string; data: Uint8Array; timer: ReturnType<typeof setTimeout> }>()

/** Deletes the stored audio of a deleted person's notes (call after the
 *  delete, with the notes its snapshot captured), keeping a copy for undo. */
export async function stashVoiceFilesWeb(notes: VoiceNoteSnapshot[]): Promise<void> {
  for (const n of notes) {
    const name = opfsName(n.filePath)
    if (!name) continue
    const data = await readMediaFile(name)
    if (data) {
      const timer = setTimeout(() => undoAudio.delete(n.id), UNDO_KEEP_MS)
      undoAudio.set(n.id, { name, data, timer })
    }
    await deleteMediaFile(name)
  }
}

/** Undo: writes the kept audio back; returns the notes that have it again. */
export async function unstashVoiceFilesWeb(notes: VoiceNoteSnapshot[]): Promise<VoiceNoteSnapshot[]> {
  const back: VoiceNoteSnapshot[] = []
  for (const n of notes) {
    const kept = undoAudio.get(n.id)
    if (!kept) continue
    await writeMediaFile(kept.name, kept.data)
    clearTimeout(kept.timer)
    undoAudio.delete(n.id)
    back.push({ ...n, filePath: `opfs:media/${kept.name}` })
  }
  return back
}

const notAvailable = (): never => {
  throw new Error('not-available')
}

/** Read-only demo: lists what exists, changes nothing. */
export function demoVoiceApi(): VoiceApi {
  return {
    list: async (pid) => VoiceNotes.forPerson(pid),
    create: async () => notAvailable(),
    update: async () => notAvailable(),
    remove: async () => notAvailable(),
    audio: async () => null,
    micAccess: async () => 'unknown',
    requestMic: async () => false,
    openMicSettings: async () => false
  }
}

/** The writable local web app. */
export function localVoiceApi(): VoiceApi {
  return {
    list: async (pid) => VoiceNotes.forPerson(pid),
    create: async (input) => {
      const id = VoiceNotes.newId()
      const mime = (input.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase()
      const name = `voice-${id}${EXT[mime] ?? '.webm'}`
      await writeMediaFile(name, input.data)
      return VoiceNotes.create({
        id,
        personId: input.personId,
        title: input.title,
        filePath: `opfs:media/${name}`,
        mimeType: mime,
        durationMs: input.durationMs
      })
    },
    update: async (id, patch) => VoiceNotes.update(id, patch),
    remove: async (id) => {
      const p = VoiceNotes.remove(id)
      const name = p ? opfsName(p) : null
      if (name) await deleteMediaFile(name)
    },
    audio: readAudio,
    micAccess,
    requestMic,
    openMicSettings: async () => false
  }
}
