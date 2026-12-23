import { useState } from 'react'
import { AudioLines, Mic, Pause, Play, Settings2, Square, Trash2, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { VoiceNote } from '@shared/types'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { SectionCard } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Notice } from '@/components/ui/notice'
import { Slider } from '@/components/ui/slider'
import { usePersonData } from '@/hooks/usePersonData'
import { isWeb } from '@/lib/demo'
import { openSettings } from '@/lib/settingsNav'
import { cn } from '@/lib/utils'
import { formatDuration, type MicErrorKind, type Recording } from '@/lib/voice/audio'
import { usePlayer, type Player } from '@/lib/voice/usePlayer'
import { useRecorder, type Recorder } from '@/lib/voice/useRecorder'
import { useAppStore } from '@/store/useAppStore'

function openAudioSettings(): void {
  // The side panel, if this stands in it, would cover them.
  useAppStore.getState().selectPerson(null)
  openSettings('audio')
}

/** What is being said right now. */
function RecordingBar({ recorder }: { recorder: Recorder }): JSX.Element {
  const { t } = useTranslation()
  const { state, elapsed, levels, pause, stop, discard } = recorder
  const paused = state === 'paused'
  return (
    <div className="flex items-center gap-3 rounded-xl bg-rose-500/[0.08] py-2 pl-4 pr-2" data-testid="voice-recording">
      <span className="relative flex h-2.5 w-2.5 shrink-0">
        {!paused && <span className="absolute h-full w-full animate-ping rounded-full bg-rose-500 opacity-60" />}
        <span className={cn('relative h-2.5 w-2.5 rounded-full', paused ? 'bg-muted-foreground/60' : 'bg-rose-500')} />
      </span>
      <span className="text-sm font-medium tabular-nums">{formatDuration(elapsed)}</span>
      <span className="flex h-6 min-w-0 flex-1 items-center gap-[2px] overflow-hidden" aria-hidden>
        {levels.map((level, i) => (
          <span
            key={i}
            className="w-[3px] shrink-0 rounded-full bg-rose-500/70 transition-[height] duration-75"
            style={{ height: `${Math.max(8, Math.round(level * 100))}%` }}
          />
        ))}
      </span>
      <Button
        size="icon"
        variant="ghost"
        className="h-8 w-8"
        title={t(paused ? 'voice.resume' : 'voice.pause')}
        onClick={pause}
      >
        {paused ? <Mic /> : <Pause />}
      </Button>
      <Button size="icon" variant="ghost" className="-ml-2 h-8 w-8" title={t('voice.discard')} onClick={discard}>
        <X />
      </Button>
      <Button size="sm" onClick={() => void stop()} data-testid="voice-stop">
        <Square className="fill-current" />
        {t('voice.stopSave')}
      </Button>
    </div>
  )
}

/** Why the microphone could not be used, and the way out of it. */
function MicProblem({ problem, onClose }: { problem: MicErrorKind; onClose: () => void }): JSX.Element {
  const { t } = useTranslation()
  const denied = problem === 'denied'
  return (
    <Notice>
      <p>{t(denied && isWeb() ? 'voice.mic_deniedBrowser' : `voice.mic_${problem}`)}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {denied && !isWeb() && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void window.api.voice.openMicSettings().then((ok) => {
                if (!ok) toast(t('voice.mic_deniedManual'))
              })
            }
          >
            {t('voice.openSystemSettings')}
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={openAudioSettings}>
          {t('voice.audioSettings')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          {t('common.close')}
        </Button>
      </div>
    </Notice>
  )
}

function VoiceNoteRow({
  note,
  player,
  onRename,
  onDelete
}: {
  note: VoiceNote
  player: Player
  onRename: (title: string) => void
  onDelete: () => void
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const [naming, setNaming] = useState<string | null>(null)
  const here = player.current === note.id
  const playing = here && player.playing
  const rename = (): void => {
    if (naming !== null && naming.trim() !== note.title) onRename(naming.trim())
    setNaming(null)
  }
  return (
    <div className="group py-2.5" data-testid="voice-note">
      <div className="flex items-center gap-3">
        <Button
          size="icon"
          variant={here ? 'default' : 'outline'}
          className="rounded-full"
          title={t(playing ? 'voice.pause' : 'voice.play')}
          onClick={() => player.toggle(note)}
        >
          {playing ? <Pause className="fill-current" /> : <Play className="ml-0.5 fill-current" />}
        </Button>
        <div className="min-w-0 flex-1">
          {naming === null ? (
            <button
              type="button"
              onClick={() => setNaming(note.title)}
              title={t('voice.rename')}
              className={cn(
                'block max-w-full truncate text-left text-[13px] font-medium hover:text-primary',
                !note.title && 'text-muted-foreground'
              )}
            >
              {note.title || t('voice.untitled')}
            </button>
          ) : (
            <Input
              autoFocus
              aria-label={t('voice.titlePlaceholder')}
              placeholder={t('voice.titlePlaceholder')}
              value={naming}
              onChange={(e) => setNaming(e.target.value)}
              onBlur={rename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') rename()
                if (e.key !== 'Escape') return
                e.stopPropagation()
                setNaming(null)
              }}
              className="h-8"
            />
          )}
          <p className="truncate text-xs text-muted-foreground">
            {new Date(note.createdAt).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
        </div>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {here && `${formatDuration(player.position * 1000)} / `}
          {formatDuration(note.durationMs)}
        </span>
        <Button
          size="icon"
          variant="ghost"
          className="h-8 w-8 text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100"
          title={t('common.delete')}
          onClick={onDelete}
        >
          <Trash2 />
        </Button>
      </div>
      {here && (
        <Slider
          label={t('voice.play')}
          value={player.position}
          max={Math.max(1, note.durationMs / 1000)}
          step={0.1}
          onChange={player.seek}
          className="ml-12 mt-1 w-[calc(100%-3rem)]"
        />
      )}
    </div>
  )
}

/** What was said about somebody, or by them: recorded, played back and named here. */
export function PersonVoiceNotes({ personId }: { personId: string }): JSX.Element {
  const { t } = useTranslation()
  const changed = useAppStore((s) => s.bumpPersonSync)
  const notes = usePersonData<VoiceNote[]>(() => window.api.voice.list(personId), [], personId)
  const player = usePlayer()
  const recorder = useRecorder(async ({ blob, mimeType, durationMs }: Recording) => {
    const data = new Uint8Array(await blob.arrayBuffer())
    await window.api.voice.create({ personId, mimeType, durationMs, data })
    changed()
  })
  const [deleting, setDeleting] = useState<VoiceNote | null>(null)
  const active = recorder.state === 'recording' || recorder.state === 'paused'

  return (
    <div data-testid="voice-notes">
      <SectionCard
        icon={AudioLines}
        title={t('voice.title')}
        bodyClassName="space-y-3"
        aside={
          <>
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8 text-muted-foreground"
              title={t('voice.audioSettings')}
              onClick={openAudioSettings}
            >
              <Settings2 />
            </Button>
            {!active && (
              <Button
                size="sm"
                variant="outline"
                busy={recorder.state !== 'idle'}
                onClick={() => void recorder.start()}
                data-testid="voice-record"
              >
                <Mic className="text-rose-500" />
                {t(recorder.state === 'saving' ? 'voice.saving' : 'voice.record')}
              </Button>
            )}
          </>
        }
      >
        {active && <RecordingBar recorder={recorder} />}
        {recorder.problem && <MicProblem problem={recorder.problem} onClose={recorder.dismissProblem} />}
        {!notes.length && !active && !recorder.problem && (
          <p className="text-[13px] text-muted-foreground">{t('voice.empty')}</p>
        )}
        {notes.length > 0 && (
          <div className="divide-y divide-border/60">
            {notes.map((note) => (
              <VoiceNoteRow
                key={note.id}
                note={note}
                player={player}
                onRename={(title) => void window.api.voice.update(note.id, { title }).then(changed)}
                onDelete={() => setDeleting(note)}
              />
            ))}
          </div>
        )}
      </SectionCard>
      <FadeOut>
        {deleting && (
          <ConfirmDialog
            open
            onOpenChange={(open) => !open && setDeleting(null)}
            title={t('voice.deleteTitle')}
            confirmLabel={t('common.delete')}
            onConfirm={() => {
              player.drop(deleting.id)
              void window.api.voice.remove(deleting.id).then(changed)
            }}
          >
            {t('voice.deleteBody', { title: deleting.title || t('voice.untitled') })}
          </ConfirmDialog>
        )}
      </FadeOut>
    </div>
  )
}
