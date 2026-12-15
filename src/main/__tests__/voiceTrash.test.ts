import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { VoiceNoteSnapshot } from '@shared/types'

// A deleted person's recordings on a real temporary data folder: set aside,
// put back by undo, and removed at the next start.
let media = ''
vi.mock('electron', () => ({ shell: {}, systemPreferences: {} }))
vi.mock('../db/connection', () => ({
  mediaDir: () => media,
  getDb: () => {
    throw new Error('no database in this test')
  }
}))

const { emptyVoiceTrash, trashVoiceFiles, untrashVoiceFiles } = await import('../voice')

const snap = (id: string, filePath: string): VoiceNoteSnapshot => ({
  id,
  personId: 'p1',
  title: '',
  mimeType: 'audio/webm',
  durationMs: 1000,
  createdAt: '2020-01-01T00:00:00.000Z',
  updatedAt: '2020-01-01T00:00:00.000Z',
  filePath
})

let voice = ''
beforeEach(() => {
  media = mkdtempSync(join(tmpdir(), 'tm-voice-'))
  voice = join(media, 'voice')
  mkdirSync(voice, { recursive: true })
})
afterEach(() => rmSync(media, { recursive: true, force: true }))

describe('voice trash', () => {
  it('sets a deleted person’s audio aside, and undo puts it back', () => {
    const file = join(voice, 'n1.webm')
    writeFileSync(file, 'audio')

    trashVoiceFiles([snap('n1', file)])
    expect(existsSync(file)).toBe(false)
    expect(readdirSync(join(voice, '.trash'))).toEqual(['n1.webm'])

    const back = untrashVoiceFiles([snap('n1', file)])
    expect(back.map((n) => n.filePath)).toEqual([file])
    expect(readFileSync(file, 'utf8')).toBe('audio')
    expect(readdirSync(join(voice, '.trash'))).toEqual([])
  })

  it('finds the audio by name when the stored path is from another machine', () => {
    writeFileSync(join(voice, 'n2.ogg'), 'audio')
    const stored = snap('n2', 'D:/elsewhere/treemonk/data/media/voice/n2.ogg')

    trashVoiceFiles([stored])
    const back = untrashVoiceFiles([stored])
    expect(back.map((n) => n.filePath)).toEqual([join(voice, 'n2.ogg')])
  })

  it('restores only notes whose audio is there, and never leaves the voice folder', () => {
    const outside = join(media, 'other.webm')
    writeFileSync(outside, 'not a recording')

    trashVoiceFiles([snap('o', outside)]) // not ours: untouched
    expect(existsSync(outside)).toBe(true)
    expect(
      untrashVoiceFiles([
        snap('o', outside),
        snap('up', join(voice, '..', '..')),
        snap('dot', '.trash'),
        snap('gone', join(voice, 'gone.webm'))
      ])
    ).toEqual([])
    expect(existsSync(outside)).toBe(true)
  })

  it('a file that could not be moved is found in place by undo', () => {
    const file = join(voice, 'n3.m4a')
    writeFileSync(file, 'audio')
    expect(untrashVoiceFiles([snap('n3', file)]).map((n) => n.id)).toEqual(['n3'])
  })

  it('empties the trash at start-up', () => {
    emptyVoiceTrash() // no trash folder yet: nothing to do
    writeFileSync(join(voice, 'n4.webm'), 'audio')
    trashVoiceFiles([snap('n4', join(voice, 'n4.webm'))])

    emptyVoiceTrash()
    expect(readdirSync(join(voice, '.trash'))).toEqual([])
    expect(untrashVoiceFiles([snap('n4', join(voice, 'n4.webm'))])).toEqual([])
  })
})
