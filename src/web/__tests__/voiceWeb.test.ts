import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VoiceNoteSnapshot } from '@shared/types'

// The browser build keeps a deleted person's recordings in memory for a while,
// so undo can write them back into browser storage.
const files = new Map<string, Uint8Array>()
vi.mock('../storage', () => ({
  readMediaFile: async (name: string) => files.get(name) ?? null,
  writeMediaFile: async (name: string, bytes: Uint8Array) => {
    files.set(name, bytes)
  },
  deleteMediaFile: async (name: string) => {
    files.delete(name)
  }
}))
vi.mock('../../main/db/voiceNotes', () => ({ VoiceNotes: {} }))

const { stashVoiceFilesWeb, unstashVoiceFilesWeb } = await import('../voice-web')

const snap = (id: string): VoiceNoteSnapshot => ({
  id,
  personId: 'p1',
  title: '',
  mimeType: 'audio/webm',
  durationMs: 1000,
  createdAt: '2020-01-01T00:00:00.000Z',
  updatedAt: '2020-01-01T00:00:00.000Z',
  filePath: `opfs:media/voice-${id}.webm`
})

beforeEach(() => files.clear())
afterEach(() => vi.useRealTimers())

describe('voice notes of a deleted person (browser)', () => {
  it('deletes the stored audio, and undo writes it back once', async () => {
    files.set('voice-a.webm', new Uint8Array([1, 2, 3]))
    await stashVoiceFilesWeb([snap('a')])
    expect(files.has('voice-a.webm')).toBe(false)

    const back = await unstashVoiceFilesWeb([snap('a'), snap('never-stashed')])
    expect(back.map((n) => n.id)).toEqual(['a'])
    expect(back[0].filePath).toBe('opfs:media/voice-a.webm')
    expect([...(files.get('voice-a.webm') ?? [])]).toEqual([1, 2, 3])
    expect(await unstashVoiceFilesWeb([snap('a')])).toEqual([])
  })

  it('lets go of the kept audio after ten minutes', async () => {
    vi.useFakeTimers()
    files.set('voice-b.webm', new Uint8Array([9]))
    await stashVoiceFilesWeb([snap('b')])
    vi.advanceTimersByTime(10 * 60 * 1000 + 1)
    expect(await unstashVoiceFilesWeb([snap('b')])).toEqual([])
    expect(files.has('voice-b.webm')).toBe(false)
  })
})
