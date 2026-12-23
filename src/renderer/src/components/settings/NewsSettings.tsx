import { useCallback, useEffect, useState } from 'react'
import { CloudOff, ExternalLink, Loader2, RefreshCw, Sparkles, Store } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '@/components/common/EmptyState'
import { Markdown } from '@/components/common/Markdown'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Notice } from '@/components/ui/notice'
import { localizeReleaseNotes } from '@/lib/releaseNotes'
import type { ReleaseEntry } from '@shared/types'
import { SettingsCard } from './SettingRow'

const numbers = (version: string): number[] =>
  version
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((part) => parseInt(part, 10) || 0)

/** Below zero if `a` is the older version, zero if they are the same. */
function compareVersions(a: string, b: string): number {
  const [x, y] = [numbers(a), numbers(b)]
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const difference = (x[i] ?? 0) - (y[i] ?? 0)
    if (difference) return difference
  }
  return 0
}

/** What has changed in which version, as published with the releases. */
export function NewsSettings(): JSX.Element {
  const { t, i18n } = useTranslation()
  const [releases, setReleases] = useState<ReleaseEntry[]>([])
  const [current, setCurrent] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async (): Promise<void> => {
    setLoading(true)
    try {
      setCurrent(await window.api.updates.version())
      setReleases(await window.api.updates.history())
    } catch {
      /* without a connection there is nothing to show */
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const age = (release: ReleaseEntry): number => (current ? compareVersions(release.version, current) : -1)
  const newer = releases.filter((release) => age(release) > 0).length

  return (
    <SettingsCard
      icon={Sparkles}
      title={t('nav.changelog')}
      note={t('changelog.subtitle')}
      aside={
        <Button size="sm" variant="outline" busy={loading} onClick={() => void load()}>
          <RefreshCw />
          {t('changelog.refresh')}
        </Button>
      }
    >
      {releases.length === 0 ? (
        <div className="flex min-h-72">
          {loading ? (
            <p className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('changelog.loading')}
            </p>
          ) : (
            <EmptyState icon={CloudOff} title={t('changelog.loadFailed')} />
          )}
        </div>
      ) : (
        <>
          <div className="space-y-2 px-5 pb-4 pt-1">
            {newer > 0 && (
              <Notice icon={Sparkles}>{t('changelog.newSince', { count: newer, version: current })}</Notice>
            )}
            {/* The Store checks every version first, so it has them later. */}
            <Notice kind="info" icon={Store}>
              {t('changelog.storeNotice')}
            </Notice>
          </div>
          {releases.map((release) => {
            const notes = localizeReleaseNotes(release.body, i18n.language)
            const { url } = release
            return (
              <article key={release.version} className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-6 px-5 py-5">
                <div className="space-y-1.5">
                  <h3 className="text-base font-semibold leading-6 tabular-nums">{release.version}</h3>
                  {age(release) > 0 && <Badge tone="time">{t('changelog.badgeNew')}</Badge>}
                  {age(release) === 0 && <Badge tone="brand">{t('changelog.badgeCurrent')}</Badge>}
                  {release.prerelease && <Badge>{t('changelog.badgePre')}</Badge>}
                  {release.publishedAt && (
                    <p className="text-xs leading-4 text-muted-foreground">
                      {new Date(release.publishedAt).toLocaleDateString(i18n.language, {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric'
                      })}
                    </p>
                  )}
                  {url && (
                    <button
                      type="button"
                      onClick={() => void window.api.app.openExternal(url)}
                      title={t('changelog.viewOnGithub')}
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                    >
                      <ExternalLink className="h-3 w-3" />
                      GitHub
                    </button>
                  )}
                </div>
                <div className="min-w-0 text-sm leading-6">
                  {notes ? (
                    <Markdown>{notes}</Markdown>
                  ) : (
                    <p className="text-muted-foreground">{release.name ?? '—'}</p>
                  )}
                </div>
              </article>
            )
          })}
        </>
      )}
    </SettingsCard>
  )
}
