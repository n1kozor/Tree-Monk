import { shell, systemPreferences } from 'electron'
import { existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync } from 'fs'
import { readFile, unlink, writeFile } from 'fs/promises'
import { basename, join, resolve, sep } from 'path'
import { mediaDir } from './db/connection'
import { VoiceNotes } from './db/voiceNotes'
import type { MicAccess, VoiceNote, VoiceNoteCreate, VoiceNoteSnapshot } from '@shared/types'

/* ───────────────────────── Voice-note audio files ───────────────────────── */

const EXT: Record<string, string> = {
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav'
}

/** `<data>/media/voice` — inside the data folder, so backups carry the audio. */
function voiceDir(): string {
  const dir = join(mediaDir(), 'voice')
  mkdirSync(dir, { recursive: true })
  return dir
}

/** Only ever touch files inside our own voice folder. */
function isOurs(p: string): boolean {
  const root = resolve(voiceDir()) + sep
  return resolve(p).startsWith(root)
}

/** A stored path may come from another machine (restored backup) — fall back to
 *  the same file name in this machine's voice folder. */
function resolveVoicePath(p: string): string {
  if (existsSync(p)) return p
  const local = join(voiceDir(), basename(p))
  return existsSync(local) ? local : p
}

export async function createVoiceNote(input: VoiceNoteCreate): Promise<VoiceNote> {
  const id = VoiceNotes.newId()
  const mime = (input.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase()
  const path = join(voiceDir(), `${id}${EXT[mime] ?? '.webm'}`)
  await writeFile(path, Buffer.from(input.data))
  try {
    return VoiceNotes.create({
      id,
      personId: input.personId,
      title: input.title,
      filePath: path,
      mimeType: mime,
      durationMs: input.durationMs
    })
  } catch (err) {
    await unlink(path).catch(() => {})
    throw err
  }
}

export async function readVoiceAudio(id: string): Promise<Uint8Array | null> {
  const p = VoiceNotes.filePath(id)
  if (!p) return null
  try {
    return new Uint8Array(await readFile(resolveVoicePath(p)))
  } catch {
    return null
  }
}

export async function removeVoiceNote(id: string): Promise<void> {
  const p = VoiceNotes.remove(id)
  if (p) {
    const real = resolveVoicePath(p)
    if (isOurs(real)) await unlink(real).catch(() => {})
  }
}

/* ─────────── Deleted people's recordings: a trash folder for undo ───────────
 * Deleting a person cascades their note rows, but the audio is only moved to
 * `media/voice/.trash`: the "Undo" right after the delete puts it back. The
 * trash is emptied at the next start, when no undo can be pending any more
 * (the single-instance lock keeps a second window out). */

const TRASH = '.trash'
/** The only file names undo moves: `<note id>.<audio ext>`, nothing else. */
const AUDIO_NAME = /^[A-Za-z0-9_-]+\.(webm|ogg|m4a|mp3|wav)$/

function trashDir(): string {
  const dir = join(voiceDir(), TRASH)
  mkdirSync(dir, { recursive: true })
  return dir
}

const isFile = (p: string): boolean => existsSync(p) && statSync(p).isFile()

/** Sets the audio of a deleted person's notes aside (call after the delete,
 *  with the notes its snapshot captured). */
export function trashVoiceFiles(notes: VoiceNoteSnapshot[]): void {
  for (const n of notes) {
    try {
      const real = resolveVoicePath(n.filePath)
      if (isOurs(real) && isFile(real)) renameSync(real, join(trashDir(), basename(real)))
    } catch {
      /* locked — the file stays where it is, and undo finds it there */
    }
  }
}

/** Undo: puts the audio back and returns the notes that have it again, with
 *  their path in the voice folder. The snapshot comes back from the renderer,
 *  so only its file NAME is used, and only within our own folders. */
export function untrashVoiceFiles(notes: VoiceNoteSnapshot[]): VoiceNoteSnapshot[] {
  const back: VoiceNoteSnapshot[] = []
  for (const n of notes) {
    const name = basename(String(n.filePath ?? ''))
    if (!AUDIO_NAME.test(name)) continue
    const home = join(voiceDir(), name)
    try {
      const trashed = join(trashDir(), name)
      if (isFile(trashed)) renameSync(trashed, home)
      if (isFile(home)) back.push({ ...n, filePath: home })
    } catch {
      /* left out: a voice note without its recording is worse than none */
    }
  }
  return back
}

/** Called once at start-up: deletes the recordings of people deleted in an
 *  earlier run. */
export function emptyVoiceTrash(): void {
  const dir = join(mediaDir(), 'voice', TRASH)
  if (!existsSync(dir)) return
  for (const f of readdirSync(dir)) {
    try {
      unlinkSync(join(dir, f))
    } catch {
      /* locked — the next start tries again */
    }
  }
}

/* ───────────────────────── Microphone permission ───────────────────────── */

/** The OS-level microphone permission for this app. macOS and Windows have one
 *  (System Settings / Privacy); Linux has no such gate (PipeWire/PulseAudio). */
export function micAccess(): MicAccess {
  if (process.platform !== 'darwin' && process.platform !== 'win32') return 'unknown'
  try {
    return systemPreferences.getMediaAccessStatus('microphone') as MicAccess
  } catch {
    return 'unknown'
  }
}

/** Asks for microphone access where the OS supports asking (macOS shows its
 *  system prompt once); elsewhere reports whether it is not blocked. */
export async function requestMicAccess(): Promise<boolean> {
  if (process.platform === 'darwin') {
    try {
      return await systemPreferences.askForMediaAccess('microphone')
    } catch {
      return false
    }
  }
  return micAccess() !== 'denied'
}

/** Opens the OS privacy page for the microphone. False where there is none. */
export async function openMicSettings(): Promise<boolean> {
  const url =
    process.platform === 'darwin'
      ? 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone'
      : process.platform === 'win32'
        ? 'ms-settings:privacy-microphone'
        : null
  if (!url) return false
  try {
    await shell.openExternal(url)
    return true
  } catch {
    return false
  }
}
