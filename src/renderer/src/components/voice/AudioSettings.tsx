import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { CircleAlert, Loader2, Mic, RefreshCw, ShieldCheck, Volume2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  applyOutput,
  canPickOutput,
  canRecord,
  chimeBlob,
  isBrowserBuild,
  listAudioDevices,
  micErrorKind,
  openMic,
  watchLevel,
  type AudioDevices,
  type MicErrorKind
} from '@/lib/voice/audio'
import { useVoicePrefs } from '@/lib/voice/prefs'
import type { MicAccess } from '@shared/types'

const selectCls =
  'h-9 w-full rounded-xl border border-input bg-background/40 px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40'

function Card({
  icon: Icon,
  title,
  desc,
  children
}: {
  icon: typeof Mic
  title: string
  desc?: string
  children: React.ReactNode
}): JSX.Element {
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex items-start gap-2.5 border-b border-border/60 bg-muted/30 px-4 py-3">
        <div className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-primary/10">
          <Icon className="h-4 w-4 text-primary" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold leading-7">{title}</h3>
          {desc && <p className="-mt-0.5 text-xs text-muted-foreground">{desc}</p>}
        </div>
      </div>
      <div className="space-y-4 p-4">{children}</div>
    </section>
  )
}

/**
 * Settings → Sound: microphone and speaker choice (with live test) and the OS
 * microphone permission. Device access is requested automatically when the
 * page opens.
 */
export function AudioSettings(): JSX.Element {
  const { t } = useTranslation()
  const prefs = useVoicePrefs()

  const [devices, setDevices] = useState<AudioDevices>({ inputs: [], outputs: [], labelled: false })
  const [access, setAccess] = useState<MicAccess>('unknown')
  const [micError, setMicError] = useState<MicErrorKind | null>(null)
  const [asking, setAsking] = useState(false)

  const reloadDevices = useCallback(async (): Promise<void> => {
    try {
      setDevices(await listAudioDevices())
    } catch {
      /* no device API */
    }
  }, [])

  /** Asks for the microphone (OS prompt on macOS, browser prompt on the web)
   *  — this is also what makes the device names visible. */
  const askAccess = useCallback(async (): Promise<void> => {
    if (!canRecord()) return setMicError('unsupported')
    setAsking(true)
    setMicError(null)
    try {
      const a = await window.api.voice.micAccess()
      if (a === 'not-determined') await window.api.voice.requestMic()
      const s = await openMic('')
      s.getTracks().forEach((tr) => tr.stop())
    } catch (err) {
      setMicError(micErrorKind(err))
    } finally {
      setAccess(await window.api.voice.micAccess())
      await reloadDevices()
      setAsking(false)
    }
  }, [reloadDevices])

  useEffect(() => {
    void (async () => {
      setAccess(await window.api.voice.micAccess())
      const d = await listAudioDevices().catch(() => null)
      if (d) setDevices(d)
      // Ask right away when nothing has been granted yet (device names are
      // hidden until then); never re-prompt after an explicit "no".
      const a = await window.api.voice.micAccess()
      if ((!d || !d.labelled) && a !== 'denied' && a !== 'restricted') await askAccess()
    })()
    const md = navigator.mediaDevices
    const onChange = (): void => void reloadDevices()
    md?.addEventListener?.('devicechange', onChange)
    return () => md?.removeEventListener?.('devicechange', onChange)
  }, [askAccess, reloadDevices])

  /* ── Microphone test ── */
  const [testing, setTesting] = useState(false)
  const [level, setLevel] = useState(0)
  const testStop = useRef<(() => void) | null>(null)

  const stopTest = (): void => {
    testStop.current?.()
    testStop.current = null
    setTesting(false)
    setLevel(0)
  }
  const startTest = async (): Promise<void> => {
    setMicError(null)
    try {
      const s = await openMic(prefs.inputId)
      let last = 0
      const stopLevel = watchLevel(s, (v) => {
        const now = performance.now()
        if (now - last > 60) {
          last = now
          setLevel(v)
        }
      })
      testStop.current = () => {
        stopLevel()
        s.getTracks().forEach((tr) => tr.stop())
      }
      setTesting(true)
      void reloadDevices()
    } catch (err) {
      setMicError(micErrorKind(err))
    }
  }
  useEffect(() => () => testStop.current?.(), [])
  // Switching device while testing → restart on the new one.
  useEffect(() => {
    if (!testStop.current) return
    stopTest()
    void startTest()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.inputId])

  /* ── Speaker test ── */
  const testSpeaker = async (): Promise<void> => {
    const url = URL.createObjectURL(chimeBlob())
    const el = new Audio(url)
    el.onended = (): void => URL.revokeObjectURL(url)
    await applyOutput(el, prefs.outputId)
    try {
      await el.play()
    } catch {
      URL.revokeObjectURL(url)
      toast.error(t('voice.playError'))
    }
  }

  const accessLabel: Record<MicAccess, string> = {
    granted: t('voice.permGranted'),
    denied: t('voice.permDenied'),
    restricted: t('voice.permDenied'),
    'not-determined': t('voice.permAsk'),
    unknown: devices.labelled ? t('voice.permGranted') : t('voice.permUnknown')
  }
  const blocked = access === 'denied' || access === 'restricted' || micError === 'denied'

  return (
    <div className="space-y-5" data-testid="audio-settings">
      {/* ── Microphone ── */}
      <Card icon={Mic} title={t('voice.mic')} desc={t('voice.micDesc')}>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium',
              blocked
                ? 'bg-destructive/10 text-destructive'
                : access === 'granted' || devices.labelled
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-muted text-muted-foreground'
            )}
          >
            {blocked ? <CircleAlert className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
            {t('voice.permission')}: {blocked ? t('voice.permDenied') : accessLabel[access]}
          </span>
          {!blocked && !devices.labelled && (
            <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" disabled={asking} onClick={() => void askAccess()}>
              {asking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mic className="h-3.5 w-3.5" />}
              {t('voice.allowMic')}
            </Button>
          )}
          {blocked && !isBrowserBuild() && (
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
        </div>
        {micError && micError !== 'denied' && (
          <p className="rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-700 dark:text-amber-300">
            {t(`voice.mic_${micError}`)}
          </p>
        )}
        {blocked && (
          <p className="text-xs text-muted-foreground">
            {t(isBrowserBuild() ? 'voice.mic_deniedBrowser' : 'voice.mic_denied')}
          </p>
        )}

        <div className="flex items-end gap-2">
          <label className="min-w-0 flex-1 space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">{t('voice.inputDevice')}</span>
            <select
              className={selectCls}
              value={devices.inputs.some((d) => d.id === prefs.inputId) ? prefs.inputId : ''}
              onChange={(e) => prefs.update({ inputId: e.target.value })}
              data-testid="voice-input-select"
            >
              <option value="">{t('voice.systemDefault')}</option>
              {devices.inputs.map((d, i) => (
                <option key={d.id} value={d.id}>
                  {d.label || t('voice.deviceN', { n: i + 1 })}
                </option>
              ))}
            </select>
          </label>
          <Button size="icon" variant="ghost" className="h-9 w-9" title={t('voice.refreshDevices')} onClick={() => void reloadDevices()}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex items-center gap-3">
          <Button
            size="sm"
            variant={testing ? 'secondary' : 'outline'}
            className="h-8 shrink-0 gap-1.5 text-xs"
            disabled={blocked}
            onClick={() => (testing ? stopTest() : void startTest())}
          >
            {testing ? <X className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            {testing ? t('voice.testMicStop') : t('voice.testMic')}
          </Button>
          <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-lime-400 to-amber-400 transition-[width] duration-75"
              style={{ width: `${Math.round(level * 100)}%` }}
            />
          </div>
        </div>
        {testing && <p className="text-xs text-muted-foreground">{t('voice.testMicHint')}</p>}
      </Card>

      {/* ── Speaker ── */}
      <Card icon={Volume2} title={t('voice.speaker')} desc={t('voice.speakerDesc')}>
        {canPickOutput() ? (
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted-foreground">{t('voice.outputDevice')}</span>
            <select
              className={selectCls}
              value={devices.outputs.some((d) => d.id === prefs.outputId) ? prefs.outputId : ''}
              onChange={(e) => prefs.update({ outputId: e.target.value })}
              data-testid="voice-output-select"
            >
              <option value="">{t('voice.systemDefault')}</option>
              {devices.outputs.map((d, i) => (
                <option key={d.id} value={d.id}>
                  {d.label || t('voice.deviceN', { n: i + 1 })}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="text-xs text-muted-foreground">{t('voice.speakerUnsupported')}</p>
        )}
        <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => void testSpeaker()}>
          <Volume2 className="h-3.5 w-3.5" />
          {t('voice.testSpeaker')}
        </Button>
      </Card>
    </div>
  )
}
