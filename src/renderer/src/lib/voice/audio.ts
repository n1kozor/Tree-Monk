/**
 * Microphone / speaker plumbing for voice notes — plain Web APIs, so it works
 * the same in Electron on Windows, macOS and Linux and in the browser build.
 */

/** Recording formats in order of preference: Opus in WebM (Chromium, Firefox),
 *  Opus in Ogg (Firefox), AAC in MP4 (Safari). */
const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']

export function pickRecordMime(): string {
  if (typeof MediaRecorder === 'undefined') return ''
  for (const m of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m
    } catch {
      /* ignore */
    }
  }
  return ''
}

/** The browser build (treemonk.eu/webapp) — permissions live in the browser,
 *  not in the operating system's privacy settings. */
export const isBrowserBuild = (): boolean =>
  typeof window !== 'undefined' && (window as unknown as { __TREEMONK_WEB__?: boolean }).__TREEMONK_WEB__ === true

export const canRecord = (): boolean =>
  typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

/** Opens the microphone. A remembered device that is gone (unplugged headset)
 *  silently falls back to the system default. */
export async function openMic(deviceId: string): Promise<MediaStream> {
  const base: MediaTrackConstraints = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: 1
  }
  if (deviceId) {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: { ...base, deviceId: { exact: deviceId } } })
    } catch (err) {
      const name = (err as DOMException)?.name
      if (name !== 'OverconstrainedError' && name !== 'NotFoundError') throw err
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio: base })
}

export type MicErrorKind = 'denied' | 'notFound' | 'busy' | 'unsupported' | 'other'

export function micErrorKind(err: unknown): MicErrorKind {
  const name = (err as DOMException)?.name
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'denied'
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'notFound'
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'busy'
  if (!canRecord()) return 'unsupported'
  return 'other'
}

/** Live input level (0…1) of a stream, reported every animation frame. */
export function watchLevel(stream: MediaStream, onLevel: (v: number) => void): () => void {
  const ctx = new AudioContext()
  const src = ctx.createMediaStreamSource(stream)
  const an = ctx.createAnalyser()
  an.fftSize = 1024
  src.connect(an)
  const buf = new Float32Array(an.fftSize)
  let raf = 0
  const tick = (): void => {
    an.getFloatTimeDomainData(buf)
    let sum = 0
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i]
    // RMS → a perceptual-ish 0…1 scale (speech sits around 0.3–0.7).
    const rms = Math.sqrt(sum / buf.length)
    onLevel(Math.min(1, Math.sqrt(rms) * 1.6))
    raf = requestAnimationFrame(tick)
  }
  tick()
  return () => {
    cancelAnimationFrame(raf)
    try {
      src.disconnect()
    } catch {
      /* already gone */
    }
    void ctx.close()
  }
}

export interface AudioDevices {
  inputs: { id: string; label: string }[]
  outputs: { id: string; label: string }[]
  /** False until the user allowed the microphone once — the browser hides
   *  device names until then. */
  labelled: boolean
}

export async function listAudioDevices(): Promise<AudioDevices> {
  if (!navigator.mediaDevices?.enumerateDevices) return { inputs: [], outputs: [], labelled: false }
  const all = await navigator.mediaDevices.enumerateDevices()
  // 'default' / 'communications' are aliases of real devices — the "system
  // default" choice ('' in prefs) already covers them.
  const real = (d: MediaDeviceInfo): boolean => d.deviceId !== 'default' && d.deviceId !== 'communications'
  const pick = (kind: MediaDeviceKind): { id: string; label: string }[] =>
    all.filter((d) => d.kind === kind && d.deviceId && real(d)).map((d) => ({ id: d.deviceId, label: d.label }))
  return {
    inputs: pick('audioinput'),
    outputs: pick('audiooutput'),
    labelled: all.some((d) => d.kind === 'audioinput' && !!d.label)
  }
}

/** Speaker choice is a Chromium feature (Electron, Chrome, Edge); elsewhere the
 *  system default plays. */
export const canPickOutput = (): boolean =>
  typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype

export async function applyOutput(el: HTMLMediaElement, deviceId: string): Promise<void> {
  if (!canPickOutput()) return
  try {
    await (el as HTMLMediaElement & { setSinkId(id: string): Promise<void> }).setSinkId(deviceId)
  } catch {
    /* device gone — keep playing on the default */
  }
}

/**
 * Loads a recording into an <audio> element so it can be played AND seeked.
 * MediaRecorder's WebM files carry no duration (the browser reports Infinity
 * and refuses to seek) — jumping far past the end once makes it scan the file
 * and learn the real length; then we rewind.
 */
export function loadForPlayback(el: HTMLAudioElement, src: string): Promise<void> {
  return new Promise((resolve) => {
    let settled = false
    const finish = (): void => {
      if (settled) return
      settled = true
      el.removeEventListener('loadedmetadata', onMeta)
      el.removeEventListener('durationchange', onDuration)
      el.removeEventListener('error', finish)
      resolve()
    }
    const onDuration = (): void => {
      if (Number.isFinite(el.duration)) {
        el.currentTime = 0
        finish()
      }
    }
    const onMeta = (): void => {
      if (Number.isFinite(el.duration)) return finish()
      el.addEventListener('durationchange', onDuration)
      el.currentTime = 1e101
    }
    el.addEventListener('loadedmetadata', onMeta)
    el.addEventListener('error', finish)
    el.preload = 'auto'
    el.src = src
    el.load()
    window.setTimeout(finish, 2500)
  })
}

/** A short two-tone chime as a WAV blob — the speaker test. */
export function chimeBlob(): Blob {
  const rate = 44100
  const secs = 0.9
  const n = Math.floor(rate * secs)
  const data = new Int16Array(n)
  for (let i = 0; i < n; i++) {
    const t = i / rate
    const f = t < secs / 2 ? 660 : 880
    const local = t < secs / 2 ? t : t - secs / 2
    const env = Math.min(1, local * 40) * Math.exp(-local * 5)
    data[i] = Math.round(Math.sin(2 * Math.PI * f * t) * env * 0.5 * 32767)
  }
  const header = new ArrayBuffer(44)
  const v = new DataView(header)
  const str = (o: number, s: string): void => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i))
  }
  str(0, 'RIFF')
  v.setUint32(4, 36 + data.byteLength, true)
  str(8, 'WAVE')
  str(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  str(36, 'data')
  v.setUint32(40, data.byteLength, true)
  return new Blob([header, data.buffer], { type: 'audio/wav' })
}

export interface Recording {
  blob: Blob
  mimeType: string
  durationMs: number
}

/**
 * One microphone recording: start → (pause/resume) → stop. The duration counts
 * only the time actually recorded (pauses excluded).
 */
export class VoiceRecorder {
  private rec: MediaRecorder | null = null
  private stream: MediaStream | null = null
  private chunks: Blob[] = []
  private stopLevel: (() => void) | null = null
  private activeSince = 0
  private accumulated = 0
  mimeType = ''

  async start(deviceId: string, onLevel: (v: number) => void): Promise<void> {
    this.stream = await openMic(deviceId)
    const mime = pickRecordMime()
    try {
      this.rec = new MediaRecorder(this.stream, mime ? { mimeType: mime, audioBitsPerSecond: 48_000 } : undefined)
    } catch {
      this.rec = new MediaRecorder(this.stream)
    }
    this.mimeType = (this.rec.mimeType || mime || 'audio/webm').split(';')[0]
    this.chunks = []
    this.rec.ondataavailable = (e): void => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data)
    }
    this.rec.start(1000)
    this.accumulated = 0
    this.activeSince = performance.now()
    this.stopLevel = watchLevel(this.stream, onLevel)
  }

  get paused(): boolean {
    return this.rec?.state === 'paused'
  }

  elapsedMs(): number {
    return this.accumulated + (this.activeSince ? performance.now() - this.activeSince : 0)
  }

  pause(): void {
    if (this.rec?.state !== 'recording') return
    this.rec.pause()
    this.accumulated += performance.now() - this.activeSince
    this.activeSince = 0
  }

  resume(): void {
    if (this.rec?.state !== 'paused') return
    this.rec.resume()
    this.activeSince = performance.now()
  }

  stop(): Promise<Recording | null> {
    const rec = this.rec
    if (!rec || rec.state === 'inactive') {
      this.release()
      return Promise.resolve(null)
    }
    const durationMs = this.elapsedMs()
    return new Promise((resolve) => {
      rec.onstop = (): void => {
        const blob = new Blob(this.chunks, { type: this.mimeType })
        this.release()
        resolve(blob.size > 0 ? { blob, mimeType: this.mimeType, durationMs } : null)
      }
      rec.stop()
    })
  }

  cancel(): void {
    if (this.rec && this.rec.state !== 'inactive') {
      this.rec.onstop = null
      try {
        this.rec.stop()
      } catch {
        /* ignore */
      }
    }
    this.release()
  }

  private release(): void {
    this.stopLevel?.()
    this.stopLevel = null
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    this.rec = null
    this.chunks = []
    this.activeSince = 0
  }
}

/** "m:ss" (or "h:mm:ss") for a duration. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}
