import { useCallback, useEffect, useRef, useState } from 'react'
import { AudioLines, Headphones, Mic, RefreshCw, Volume2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { SettingRow, SettingsCard } from '@/components/settings/SettingRow'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import { Select } from '@/components/ui/select'
import { isWeb } from '@/lib/demo'
import {
  applyOutput,
  canPickOutput,
  canRecord,
  chimeBlob,
  listAudioDevices,
  micErrorKind,
  openMic,
  watchLevel,
  type AudioDevice,
  type AudioDevices,
  type MicErrorKind
} from '@/lib/voice/audio'
import { useVoicePrefs } from '@/lib/voice/prefs'
import type { MicAccess } from '@shared/types'

/**
 * The microphone and the speaker of the voice notes, each with a way to try it, and
 * the permission to use the microphone, which is asked for as this page opens.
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

  /** Asks for the microphone (the system's question on macOS, the browser's on the
   *  web) — this is also what makes the names of the devices visible. */
  const askAccess = useCallback(async (): Promise<void> => {
    if (!canRecord()) return setMicError('unsupported')
    setAsking(true)
    setMicError(null)
    try {
      if ((await window.api.voice.micAccess()) === 'not-determined') await window.api.voice.requestMic()
      const stream = await openMic('')
      stream.getTracks().forEach((track) => track.stop())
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
      const found = await listAudioDevices().catch(() => null)
      if (found) setDevices(found)
      const now = await window.api.voice.micAccess()
      setAccess(now)
      // Ask right away when nothing has been granted yet; never again after a "no".
      if (!found?.labelled && now !== 'denied' && now !== 'restricted') await askAccess()
    })()
    const media = navigator.mediaDevices
    const onChange = (): void => void reloadDevices()
    media?.addEventListener?.('devicechange', onChange)
    return () => media?.removeEventListener?.('devicechange', onChange)
  }, [askAccess, reloadDevices])

  /** How loud the microphone is right now, while it is being tried. */
  const [level, setLevel] = useState<number | null>(null)
  const stopListening = useRef<(() => void) | null>(null)

  const stopTest = (): void => {
    stopListening.current?.()
    stopListening.current = null
    setLevel(null)
  }
  const startTest = async (): Promise<void> => {
    setMicError(null)
    try {
      const stream = await openMic(prefs.inputId)
      let last = 0
      const stopLevel = watchLevel(stream, (loudness) => {
        const now = performance.now()
        if (now - last < 60) return
        last = now
        setLevel(loudness)
      })
      stopListening.current = () => {
        stopLevel()
        stream.getTracks().forEach((track) => track.stop())
      }
      setLevel(0)
      void reloadDevices()
    } catch (err) {
      setMicError(micErrorKind(err))
    }
  }
  useEffect(() => () => stopListening.current?.(), [])
  // Another microphone chosen during the test: go on with that one.
  useEffect(() => {
    if (!stopListening.current) return
    stopTest()
    void startTest()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.inputId])

  const testSpeaker = async (): Promise<void> => {
    const url = URL.createObjectURL(chimeBlob())
    const sound = new Audio(url)
    sound.onended = (): void => URL.revokeObjectURL(url)
    await applyOutput(sound, prefs.outputId)
    try {
      await sound.play()
    } catch {
      URL.revokeObjectURL(url)
      toast.error(t('voice.playError'))
    }
  }

  const choices = (list: AudioDevice[]): { value: string; label: string }[] => [
    { value: '', label: t('voice.systemDefault') },
    ...list.map((d, i) => ({ value: d.id, label: d.label || t('voice.deviceN', { n: i + 1 }) }))
  ]
  // A device that is not plugged in now: the system's own takes over.
  const chosen = (list: AudioDevice[], id: string): string => (list.some((d) => d.id === id) ? id : '')

  const blocked = access === 'denied' || access === 'restricted' || micError === 'denied'
  const allowed = access === 'granted' || devices.labelled
  const testing = level !== null
  const permission = blocked
    ? 'voice.permDenied'
    : allowed
      ? 'voice.permGranted'
      : access === 'not-determined'
        ? 'voice.permAsk'
        : 'voice.permUnknown'

  return (
    <div className="space-y-4" data-testid="audio-settings">
      <SettingsCard
        icon={Mic}
        title={t('voice.mic')}
        note={t('voice.micDesc')}
        aside={
          <>
            <Badge tone={blocked ? 'danger' : allowed ? 'brand' : 'quiet'}>
              {t('voice.permission')}: {t(permission)}
            </Badge>
            {!blocked && !devices.labelled && (
              <Button size="sm" variant="outline" busy={asking} onClick={() => void askAccess()}>
                {t('voice.allowMic')}
              </Button>
            )}
          </>
        }
      >
        {(blocked || micError) && (
          <div className="px-5 pb-3 pt-1">
            <Notice>
              {t(blocked ? (isWeb() ? 'voice.mic_deniedBrowser' : 'voice.mic_denied') : `voice.mic_${micError}`)}
              {blocked && !isWeb() && (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2 flex"
                  onClick={() =>
                    void window.api.voice.openMicSettings().then((ok) => {
                      if (!ok) toast(t('voice.mic_deniedManual'))
                    })
                  }
                >
                  {t('voice.openSystemSettings')}
                </Button>
              )}
            </Notice>
          </div>
        )}
        <SettingRow icon={Mic} title={t('voice.inputDevice')}>
          <Button size="icon" variant="ghost" title={t('voice.refreshDevices')} onClick={() => void reloadDevices()}>
            <RefreshCw />
          </Button>
          <Select
            label={t('voice.inputDevice')}
            value={chosen(devices.inputs, prefs.inputId)}
            options={choices(devices.inputs)}
            onChange={(inputId) => prefs.update({ inputId })}
            align="end"
            className="w-60 xl:w-80"
            data-testid="voice-input-select"
          />
        </SettingRow>
        <SettingRow icon={AudioLines} title={t('voice.testMic')} note={t('voice.testMicHint')}>
          {testing && (
            <div className="mr-2 h-2 w-32 overflow-hidden rounded-full bg-muted xl:w-48" aria-hidden>
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-75"
                style={{ width: `${Math.round(level * 100)}%` }}
              />
            </div>
          )}
          <Button variant="outline" disabled={blocked} onClick={() => (testing ? stopTest() : void startTest())}>
            {t(testing ? 'voice.testMicStop' : 'voice.try')}
          </Button>
        </SettingRow>
      </SettingsCard>

      <SettingsCard icon={Volume2} title={t('voice.speaker')} note={t('voice.speakerDesc')}>
        <SettingRow
          icon={Headphones}
          title={t('voice.outputDevice')}
          note={canPickOutput() ? undefined : t('voice.speakerUnsupported')}
        >
          {canPickOutput() && (
            <Select
              label={t('voice.outputDevice')}
              value={chosen(devices.outputs, prefs.outputId)}
              options={choices(devices.outputs)}
              onChange={(outputId) => prefs.update({ outputId })}
              align="end"
              className="w-60 xl:w-80"
              data-testid="voice-output-select"
            />
          )}
        </SettingRow>
        <SettingRow icon={Volume2} title={t('voice.testSpeaker')}>
          <Button variant="outline" onClick={() => void testSpeaker()}>
            {t('voice.try')}
          </Button>
        </SettingRow>
      </SettingsCard>
    </div>
  )
}
