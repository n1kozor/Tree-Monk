import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { AudioLines, Loader2, Mic, Pause, Play, Settings2, Square, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { useDateFormat } from '@/hooks/useDateFormat'
import { useAppStore } from '@/store/useAppStore'
import { cn } from '@/lib/utils'
import { requestSettingsSection } from '@/lib/settingsNav'
import {
  VoiceRecorder,
  applyOutput,
  canRecord,
  formatDuration,
  isBrowserBuild,
  loadForPlayback,
  micErrorKind,
  type MicErrorKind
} from '@/lib/voice/audio'
import { voicePrefs } from '@/lib/voice/prefs'
import { bumpVoiceNotes, useVoiceNotesVersion } from '@/lib/voice/state'
import type { VoiceNote } from '@shared/types'

/** Longest single recording — stops (and saves) by itself after this. */
const MAX_MS = 60 * 60 * 1000
const LEVEL_BARS = 28

/**
 * Voice notes of one person: record (pause/resume), play back on the chosen
 * speaker, name and delete them. Used on the profile page and in the side panel.
 */
export function PersonVoiceNotes({ personId }: { personId: string }): JSX.Element {
  const { t } = useTranslation()
  const fmtDate = useDateFormat()
  const setView = useAppStore((s) => s.setView)
  const version = useVoiceNotesVersion((s) => s.version)

  const [notes, setNotes] = useState<VoiceNote[]>([])
  useEffect(() => {
    let alive = true
    void window.api.voice
      .list(personId)
      .then((list) => alive && setNotes(list))
      .catch(() => alive && setNotes([]))
    return () => {
      alive = false
    }
  }, [personId, version])

  const openAudioSettings = (): void => {
    requestSettingsSection('audio')
    // Close the side panel (if this list lives in it) so Settings is visible.
    useAppStore.getState().selectPerson(null)
    setView('settings')
  }

  /* ───────────── Recording ───────────── */

  const recRef = useRef<VoiceRecorder | null>(null)
  const [rec, setRec] = useState<'idle' | 'starting' | 'recording' | 'paused' | 'saving'>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [bars, setBars] = useState<number[]>(() => Array(LEVEL_BARS).fill(0))
  const levelRef = useRef(0)
  const [micError, setMicError] = useState<MicErrorKind | null>(null)

  const save = useCallback(
    async (r: VoiceRecorder, pid: string, quiet = false): Promise<void> => {
      const result = await r.stop()
      if (!result || result.durationMs < 400) {
        if (!quiet) toast(t('voice.tooShort'))
        return
      }
      const data = new Uint8Array(await result.blob.arrayBuffer())
      await window.api.voice.create({
        personId: pid,
        mimeType: result.mimeType,
        durationMs: result.durationMs,
        data
      })
      bumpVoiceNotes()
    },
    [t]
  )

  const stop = useCallback(async (): Promise<void> => {
    const r = recRef.current
    if (!r) return
    recRef.current = null
    setRec('saving')
    try {
      await save(r, personId)
    } catch (err) {
      toast.error(t('voice.saveFailed'), { description: err instanceof Error ? err.message : String(err) })
    } finally {
      setRec('idle')
    }
  }, [personId, save, t])

  const start = async (): Promise<void> => {
    setMicError(null)
    if (!canRecord()) return setMicError('unsupported')
    setRec('starting')
    try {
      const access = await window.api.voice.micAccess()
      if (access === 'denied' || access === 'restricted') {
        setMicError('denied')
        setRec('idle')
        return
      }
      // macOS shows its own permission prompt here (once); elsewhere a no-op.
      if (access === 'not-determined') await window.api.voice.requestMic()
      const r = new VoiceRecorder()
      await r.start(voicePrefs().inputId, (v) => {
        levelRef.current = v
      })
      recRef.current = r
      setElapsed(0)
      setRec('recording')
    } catch (err) {
      setMicError(micErrorKind(err))
      setRec('idle')
    }
  }

  const togglePause = (): void => {
    const r = recRef.current
    if (!r) return
    if (r.paused) {
      r.resume()
      setRec('recording')
    } else {
      r.pause()
      setRec('paused')
    }
  }

  const discard = (): void => {
    recRef.current?.cancel()
    recRef.current = null
    setRec('idle')
  }

  // Clock + level meter while recording (~12 fps is plenty for both).
  useEffect(() => {
    if (rec !== 'recording' && rec !== 'paused') return
    const id = window.setInterval(() => {
      const r = recRef.current
      if (!r) return
      const ms = r.elapsedMs()
      setElapsed(ms)
      if (ms >= MAX_MS) {
        toast(t('voice.maxReached', { min: MAX_MS / 60000 }))
        void stop()
        return
      }
      setBars((b) => [...b.slice(1), r.paused ? 0 : levelRef.current])
    }, 80)
    return () => window.clearInterval(id)
  }, [rec, stop, t])

  // Leaving the person mid-recording keeps what was said: save it.
  useEffect(
    () => () => {
      const r = recRef.current
      recRef.current = null
      if (r) void save(r, personId, true).catch(() => r.cancel())
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [personId]
  )

  /* ───────────── Playback ───────────── */

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const urls = useRef(new Map<string, string>())
  const [current, setCurrent] = useState<string | null>(null)
  const [paused, setPaused] = useState(true)
  const [pos, setPos] = useState(0)
  const seeking = useRef(false)

  const player = (): HTMLAudioElement => {
    if (audioRef.current) return audioRef.current
    const el = new Audio()
    el.ontimeupdate = (): void => {
      if (!seeking.current) setPos(el.currentTime)
    }
    el.onplay = (): void => setPaused(false)
    el.onpause = (): void => setPaused(true)
    el.onended = (): void => {
      setPaused(true)
      setPos(0)
    }
    audioRef.current = el
    return el
  }

  useEffect(
    () => () => {
      audioRef.current?.pause()
      for (const u of urls.current.values()) URL.revokeObjectURL(u)
      urls.current.clear()
    },
    []
  )
  // Stop playback when switching person.
  useEffect(() => {
    audioRef.current?.pause()
    setCurrent(null)
    setPos(0)
  }, [personId])

  const play = async (note: VoiceNote, atFraction?: number): Promise<void> => {
    const el = player()
    if (current === note.id) {
      if (atFraction !== undefined) {
        el.currentTime = (atFraction * note.durationMs) / 1000
        setPos(el.currentTime)
        if (el.paused) void el.play()
      } else if (el.paused) void el.play()
      else el.pause()
      return
    }
    let url = urls.current.get(note.id)
    if (!url) {
      const bytes = await window.api.voice.audio(note.id)
      if (!bytes) {
        toast.error(t('voice.audioMissing'))
        return
      }
      url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: note.mimeType }))
      urls.current.set(note.id, url)
    }
    el.pause()
    setCurrent(note.id)
    setPos(0)
    seeking.current = true
    try {
      await loadForPlayback(el, url)
    } finally {
      seeking.current = false
    }
    await applyOutput(el, voicePrefs().outputId)
    if (atFraction !== undefined) el.currentTime = (atFraction * note.durationMs) / 1000
    try {
      await el.play()
    } catch {
      toast.error(t('voice.playError'))
    }
  }

  /* ───────────── Edit / delete ───────────── */

  const [titleEdit, setTitleEdit] = useState<{ id: string; value: string } | null>(null)
  const [deleting, setDeleting] = useState<VoiceNote | null>(null)

  const saveTitle = async (): Promise<void> => {
    const e = titleEdit
    setTitleEdit(null)
    if (!e) return
    const note = notes.find((n) => n.id === e.id)
    if (!note || note.title === e.value.trim()) return
    await window.api.voice.update(e.id, { title: e.value })
    bumpVoiceNotes()
  }

  const remove = async (note: VoiceNote): Promise<void> => {
    if (current === note.id) {
      audioRef.current?.pause()
      setCurrent(null)
    }
    const u = urls.current.get(note.id)
    if (u) URL.revokeObjectURL(u)
    urls.current.delete(note.id)
    await window.api.voice.remove(note.id)
    bumpVoiceNotes()
  }

  const when =(iso: string): string => {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    const pad = (n: number): string => String(n).padStart(2, '0')
    return `${fmtDate(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`)} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  /* ───────────── UI ───────────── */

  const recording = rec === 'recording' || rec === 'paused'

  return (
    <div className="space-y-3" data-testid="voice-notes">
      <div className="flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <AudioLines className="h-3.5 w-3.5" />
          {t('voice.title')} ({notes.length})
        </h4>
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            title={t('voice.audioSettings')}
            onClick={openAudioSettings}
          >
            <Settings2 className="h-3.5 w-3.5" />
          </Button>
          {!recording && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 gap-1.5 text-xs"
              disabled={rec !== 'idle'}
              onClick={() => void start()}
              data-testid="voice-record"
            >
              {rec === 'starting' || rec === 'saving' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Mic className="h-3.5 w-3.5 text-rose-500" />
              )}
              {rec === 'saving' ? t('voice.saving') : t('voice.record')}
            </Button>
          )}
        </div>
      </div>

      {recording && (
        <div
          className="flex items-center gap-3 rounded-xl border border-rose-500/30 bg-rose-500/[0.06] px-3 py-2"
          data-testid="voice-recording"
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            {rec === 'recording' && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-60" />
            )}
            <span
              className={cn(
                'relative inline-flex h-2.5 w-2.5 rounded-full',
                rec === 'recording' ? 'bg-rose-500' : 'bg-muted-foreground/60'
              )}
            />
          </span>
          <span className="font-mono text-sm tabular-nums">{formatDuration(elapsed)}</span>
          <div className="flex h-6 min-w-0 flex-1 items-center gap-[2px]" aria-hidden>
            {bars.map((v, i) => (
              <span
                key={i}
                className="w-[3px] shrink-0 rounded-full bg-rose-500/70 transition-[height] duration-75"
                style={{ height: `${Math.max(8, Math.round(v * 100))}%` }}
              />
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              title={rec === 'paused' ? t('voice.resume') : t('voice.pause')}
              onClick={togglePause}
            >
              {rec === 'paused' ? <Mic className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            </Button>
            <Button size="sm" className="h-7 gap-1.5 text-xs" onClick={() => void stop()} data-testid="voice-stop">
              <Square className="h-3 w-3 fill-current" />
              {t('voice.stopSave')}
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" title={t('voice.discard')} onClick={discard}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      {micError && (
        <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-300">
          <p>{t(micError === 'denied' && isBrowserBuild() ? 'voice.mic_deniedBrowser' : `voice.mic_${micError}`)}</p>
          <div className="flex flex-wrap gap-1.5">
            {micError === 'denied' && !isBrowserBuild() && (
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() =>
                  void window.api.voice.openMicSettings().then((ok) => {
                    if (!ok) toast(t('voice.mic_deniedManual'))
                  })
                }
              >
                {t('voice.openSystemSettings')}
              </Button>
            )}
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={openAudioSettings}>
              {t('voice.audioSettings')}
            </Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setMicError(null)}>
              {t('common.close')}
            </Button>
          </div>
        </div>
      )}

      {notes.length === 0 && !recording ? (
        <p className="py-3 text-center text-sm text-muted-foreground">{t('voice.empty')}</p>
      ) : (
        <div className="space-y-2">
          {notes.map((note) => {
            const isCurrent = current === note.id
            const dur = Math.max(1, note.durationMs / 1000)
            const frac = isCurrent ? Math.min(1, pos / dur) : 0
            return (
              <div
                key={note.id}
                className="group rounded-xl border border-border/40 bg-secondary/40 p-2.5 transition-colors hover:border-primary/30"
                data-testid="voice-note"
              >
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void play(note)}
                    title={isCurrent && !paused ? t('voice.pause') : t('voice.play')}
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm transition-transform hover:scale-105"
                  >
                    {isCurrent && !paused ? (
                      <Pause className="h-3.5 w-3.5 fill-current" />
                    ) : (
                      <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    {titleEdit?.id === note.id ? (
                      <input
                        autoFocus
                        value={titleEdit.value}
                        placeholder={t('voice.titlePlaceholder')}
                        onChange={(e) => setTitleEdit({ id: note.id, value: e.target.value })}
                        onBlur={() => void saveTitle()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void saveTitle()
                          if (e.key === 'Escape') {
                            e.stopPropagation()
                            setTitleEdit(null)
                          }
                        }}
                        className="h-6 w-full rounded-md border border-input bg-background/60 px-1.5 text-sm outline-none focus:ring-2 focus:ring-ring/40"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setTitleEdit({ id: note.id, value: note.title })}
                        title={t('voice.rename')}
                        className={cn(
                          'block max-w-full truncate text-left text-sm font-medium hover:text-primary',
                          !note.title && 'text-muted-foreground'
                        )}
                      >
                        {note.title || t('voice.untitled')}
                      </button>
                    )}
                    <p className="text-[11px] text-muted-foreground">{when(note.createdAt)}</p>
                  </div>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                    {isCurrent ? `${formatDuration(pos * 1000)} / ` : ''}
                    {formatDuration(note.durationMs)}
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100"
                    title={t('common.delete')}
                    onClick={() => setDeleting(note)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>

                {/* Seek bar — click anywhere to jump there. */}
                <div
                  role="slider"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(dur)}
                  aria-valuenow={Math.round(isCurrent ? pos : 0)}
                  tabIndex={-1}
                  className="mt-2 h-1.5 cursor-pointer overflow-hidden rounded-full bg-muted"
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect()
                    void play(note, Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)))
                  }}
                >
                  <div className="h-full rounded-full bg-primary transition-[width] duration-150" style={{ width: `${frac * 100}%` }} />
                </div>
              </div>
            )
          })}
        </div>
      )}

      {deleting && (
        <ConfirmDialog
          open={!!deleting}
          onOpenChange={(v) => !v && setDeleting(null)}
          title={t('voice.deleteTitle')}
          confirmLabel={t('common.delete')}
          onConfirm={() => {
            const n = deleting
            setDeleting(null)
            void remove(n)
          }}
        >
          {t('voice.deleteBody', { title: deleting.title || t('voice.untitled') })}
        </ConfirmDialog>
      )}
    </div>
  )
}
