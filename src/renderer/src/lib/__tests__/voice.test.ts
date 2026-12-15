import { describe, expect, it } from 'vitest'
import { formatDuration, pickRecordMime } from '../voice/audio'

describe('voice helpers', () => {
  it('formats durations', () => {
    expect(formatDuration(0)).toBe('0:00')
    expect(formatDuration(5_400)).toBe('0:05')
    expect(formatDuration(65_000)).toBe('1:05')
    expect(formatDuration(3_725_000)).toBe('1:02:05')
    expect(formatDuration(-10)).toBe('0:00')
  })

  it('picks no recording format where MediaRecorder is missing', () => {
    expect(pickRecordMime()).toBe('')
  })
})
