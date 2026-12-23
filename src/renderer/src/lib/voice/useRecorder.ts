import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { canRecord, micErrorKind, VoiceRecorder, type MicErrorKind, type Recording } from '@/lib/voice/audio'
import { voicePrefs } from '@/lib/voice/prefs'

/** After this a recording ends by itself; what was said is kept. */
const LONGEST = 60 * 60 * 1000
/** Anything shorter was a slip of the finger. */
const SHORTEST = 400
const LEVELS = 28

export interface Recorder {
  state: 'idle' | 'starting' | 'recording' | 'paused' | 'saving'
  /** Milliseconds so far. */
  elapsed: number
  /** How loud it was lately, 0 to 1; the newest last. */
  levels: number[]
  /** Why it could not begin. */
  problem: MicErrorKind | null
  start: () => Promise<void>
  /** Halts it, or goes on. */
  pause: () => void
  /** Ends it and has it stored. */
  stop: () => Promise<void>
  discard: () => void
  dismissProblem: () => void
}

/** Records with the microphone chosen in the settings. Whoever leaves in the middle of
 *  it does not lose what was said so far.
 *  @param store what becomes of a recording */
export function useRecorder(store: (recording: Recording) => Promise<void>): Recorder {
  const { t } = useTranslation()
  const running = useRef<VoiceRecorder | null>(null)
  const gone = useRef(false)
  const loudness = useRef(0)
  const latest = useRef(store)
  latest.current = store
  const [state, setState] = useState<Recorder['state']>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [levels, setLevels] = useState<number[]>([])
  const [problem, setProblem] = useState<MicErrorKind | null>(null)

  const stop = useCallback(async () => {
    const recorder = running.current
    if (!recorder) return
    running.current = null
    setState('saving')
    try {
      const recording = await recorder.stop()
      if (recording && recording.durationMs >= SHORTEST) await latest.current(recording)
      else toast(t('voice.tooShort'))
    } catch (err) {
      toast.error(t('voice.saveFailed'), { description: err instanceof Error ? err.message : String(err) })
    } finally {
      setState('idle')
    }
  }, [t])

  const start = async (): Promise<void> => {
    setProblem(null)
    if (!canRecord()) return setProblem('unsupported')
    setState('starting')
    try {
      const access = await window.api.voice.micAccess()
      if (access === 'denied' || access === 'restricted') {
        setProblem('denied')
        setState('idle')
        return
      }
      // macOS asks the user here, once; the others do not.
      if (access === 'not-determined') await window.api.voice.requestMic()
      const recorder = new VoiceRecorder()
      await recorder.start(voicePrefs().inputId, (level) => (loudness.current = level))
      // Left while the microphone was still being opened.
      if (gone.current) return recorder.cancel()
      running.current = recorder
      setElapsed(0)
      setLevels(Array(LEVELS).fill(0))
      setState('recording')
    } catch (err) {
      setProblem(micErrorKind(err))
      setState('idle')
    }
  }

  const pause = (): void => {
    const recorder = running.current
    if (!recorder) return
    if (recorder.paused) recorder.resume()
    else recorder.pause()
    setState(recorder.paused ? 'paused' : 'recording')
  }
  const discard = (): void => {
    running.current?.cancel()
    running.current = null
    setState('idle')
  }

  const active = state === 'recording' || state === 'paused'
  useEffect(() => {
    if (!active) return
    const clock = window.setInterval(() => {
      const recorder = running.current
      if (!recorder) return
      const now = recorder.elapsedMs()
      setElapsed(now)
      setLevels((was) => [...was.slice(1), recorder.paused ? 0 : loudness.current])
      if (now >= LONGEST) {
        toast(t('voice.maxReached', { min: LONGEST / 60_000 }))
        void stop()
      }
    }, 80)
    return () => window.clearInterval(clock)
  }, [active, stop, t])

  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      const recorder = running.current
      running.current = null
      void recorder
        ?.stop()
        .then(async (r) => {
          if (r && r.durationMs >= SHORTEST) await latest.current(r)
        })
        .catch(() => recorder.cancel())
    }
  }, [])

  return { state, elapsed, levels, problem, start, pause, stop, discard, dismissProblem: () => setProblem(null) }
}
