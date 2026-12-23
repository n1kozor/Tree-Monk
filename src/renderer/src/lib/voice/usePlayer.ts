import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { VoiceNote } from '@shared/types'
import { applyOutput, loadForPlayback } from '@/lib/voice/audio'
import { voicePrefs } from '@/lib/voice/prefs'

export interface Player {
  /** The note that plays, or is halted. */
  current: string | null
  playing: boolean
  /** Where it stands, in seconds. */
  position: number
  /** Plays a note, halts it, or goes on with it. */
  toggle: (note: VoiceNote) => void
  /** Goes to a place in the note that plays. */
  seek: (seconds: number) => void
  /** Falls silent, and forgets the note: it is about to be deleted. */
  drop: (id: string) => void
}

/** Plays one voice note at a time, on the speaker chosen in the settings. */
export function usePlayer(): Player {
  const { t } = useTranslation()
  const [current, setCurrent] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const sounds = useRef(new Map<string, string>())
  const element = useRef<HTMLAudioElement | null>(null)
  // Set while a sound is made ready, which moves about in it to learn its length.
  const loading = useRef(false)

  const audio = (): HTMLAudioElement => {
    if (!element.current) {
      const el = new Audio()
      el.ontimeupdate = () => !loading.current && setPosition(el.currentTime)
      el.onplay = () => setPlaying(true)
      el.onpause = () => setPlaying(false)
      el.onended = () => {
        setPlaying(false)
        setPosition(0)
      }
      element.current = el
    }
    return element.current
  }

  useEffect(
    () => () => {
      element.current?.pause()
      for (const url of sounds.current.values()) URL.revokeObjectURL(url)
      sounds.current.clear()
    },
    []
  )

  const play = async (note: VoiceNote): Promise<void> => {
    const el = audio()
    el.pause()
    let url = sounds.current.get(note.id)
    if (!url) {
      const bytes = await window.api.voice.audio(note.id)
      if (!bytes) {
        toast.error(t('voice.audioMissing'))
        return
      }
      url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: note.mimeType }))
      sounds.current.set(note.id, url)
    }
    setCurrent(note.id)
    setPosition(0)
    loading.current = true
    try {
      await loadForPlayback(el, url)
      await applyOutput(el, voicePrefs().outputId)
      await el.play()
    } catch {
      toast.error(t('voice.playError'))
    } finally {
      loading.current = false
    }
  }

  const toggle = (note: VoiceNote): void => {
    const el = audio()
    if (current !== note.id) void play(note)
    else if (el.paused) void el.play()
    else el.pause()
  }
  const seek = (seconds: number): void => {
    audio().currentTime = seconds
    setPosition(seconds)
  }
  const drop = useCallback((id: string): void => {
    const url = sounds.current.get(id)
    if (!url) return
    if (element.current?.src === url) {
      element.current.pause()
      setCurrent(null)
    }
    URL.revokeObjectURL(url)
    sounds.current.delete(id)
  }, [])

  return { current, playing, position, toggle, seek, drop }
}
