import { randomUUID } from 'crypto'
import { getDb } from './connection'
import type { VoiceNote, VoiceNotePatch, VoiceNoteSnapshot } from '@shared/types'

/**
 * Voice-note rows. Pure database layer — the audio bytes are written and read
 * by the platform layer (desktop: `main/voice.ts`, browser: `web/api-browser.ts`),
 * which stores the file's location in `file_path`.
 */

interface VoiceNoteRow {
  id: string
  person_id: string
  title: string
  file_path: string
  mime_type: string
  duration_ms: number
  created_at: string
  updated_at: string
}

const map = (r: VoiceNoteRow): VoiceNote => ({
  id: r.id,
  personId: r.person_id,
  title: r.title,
  mimeType: r.mime_type,
  durationMs: r.duration_ms,
  createdAt: r.created_at,
  updatedAt: r.updated_at
})

const now = (): string => new Date().toISOString()

export const VoiceNotes = {
  newId(): string {
    return randomUUID()
  },

  /** A person's notes, newest first. */
  forPerson(personId: string): VoiceNote[] {
    return (
      getDb()
        .prepare('SELECT * FROM voice_notes WHERE person_id = ? ORDER BY created_at DESC, id')
        .all(personId) as VoiceNoteRow[]
    ).map(map)
  },

  get(id: string): VoiceNote | null {
    const r = getDb().prepare('SELECT * FROM voice_notes WHERE id = ?').get(id) as VoiceNoteRow | undefined
    return r ? map(r) : null
  },

  /** Where the audio of a note is stored (platform-specific path). */
  filePath(id: string): string | null {
    const r = getDb().prepare('SELECT file_path FROM voice_notes WHERE id = ?').get(id) as
      | { file_path: string }
      | undefined
    return r?.file_path ?? null
  },

  /** A person's notes with their audio location, for the deletion snapshot
   *  (the rows cascade away with the person). */
  forSnapshot(personId: string): VoiceNoteSnapshot[] {
    return (
      getDb()
        .prepare('SELECT * FROM voice_notes WHERE person_id = ? ORDER BY created_at, id')
        .all(personId) as VoiceNoteRow[]
    ).map((r) => ({ ...map(r), filePath: r.file_path }))
  },

  /** Re-inserts a note from a deletion snapshot, unchanged (undo). */
  restore(n: VoiceNoteSnapshot): void {
    getDb()
      .prepare(
        `INSERT OR IGNORE INTO voice_notes (id, person_id, title, file_path, mime_type, duration_ms, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        n.id,
        n.personId,
        n.title ?? '',
        n.filePath,
        n.mimeType || 'audio/webm',
        Math.max(0, Math.round(n.durationMs || 0)),
        n.createdAt,
        n.updatedAt
      )
  },

  allFilePaths(): string[] {
    return (getDb().prepare('SELECT file_path FROM voice_notes').all() as { file_path: string }[]).map(
      (r) => r.file_path
    )
  },

  create(input: {
    id: string
    personId: string
    title?: string
    filePath: string
    mimeType: string
    durationMs: number
  }): VoiceNote {
    const ts = now()
    getDb()
      .prepare(
        `INSERT INTO voice_notes (id, person_id, title, file_path, mime_type, duration_ms, created_at, updated_at)
         VALUES (@id, @person_id, @title, @file_path, @mime_type, @duration_ms, @ts, @ts)`
      )
      .run({
        id: input.id,
        person_id: input.personId,
        title: (input.title ?? '').trim(),
        file_path: input.filePath,
        mime_type: input.mimeType || 'audio/webm',
        duration_ms: Math.max(0, Math.round(input.durationMs || 0)),
        ts
      })
    return this.get(input.id)!
  },

  update(id: string, patch: VoiceNotePatch): VoiceNote | null {
    const cur = this.get(id)
    if (!cur) return null
    const title = patch.title !== undefined ? patch.title.trim() : cur.title
    getDb().prepare('UPDATE voice_notes SET title = ?, updated_at = ? WHERE id = ?').run(title, now(), id)
    return this.get(id)
  },

  /** Deletes the row; returns the audio location so the caller removes the file. */
  remove(id: string): string | null {
    const path = this.filePath(id)
    getDb().prepare('DELETE FROM voice_notes WHERE id = ?').run(id)
    return path
  },
}
