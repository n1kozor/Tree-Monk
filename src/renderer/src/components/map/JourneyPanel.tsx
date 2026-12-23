import { useTranslation } from 'react-i18next'
import { FloatingPanel } from '@/components/layout/Canvas'
import { ListRow } from '@/components/ui/list-row'
import { EVENTS } from '@/lib/eventLook'
import { eventTypeName } from '@/lib/eventType'
import type { AtlasPoint } from '@shared/types'

/** A life in places, one under the other; a click flies there. */
export function JourneyPanel({
  life,
  onPick,
  onClose
}: {
  life: readonly AtlasPoint[]
  onPick: (stop: AtlasPoint) => void
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  return (
    <FloatingPanel
      side="left"
      className="w-80"
      title={t('atlas.journey')}
      actions={
        <span className="mr-1 text-xs tabular-nums text-muted-foreground">
          {t('atlas.journeyOf', { count: life.length })}
        </span>
      }
      onClose={onClose}
    >
      {life.length > 0 ? (
        <ol className="p-2">
          {life.map((stop, i) => {
            const { icon: Icon, color } = EVENTS[stop.kind]
            const { type, detail } = stop
            return (
              <li key={i} className="relative">
                {i > 0 && <span className="absolute left-[1.0625rem] top-0 h-1.5 w-px bg-border" />}
                {i < life.length - 1 && <span className="absolute bottom-0 left-[1.0625rem] top-8 w-px bg-border" />}
                <ListRow onClick={() => onPick(stop)} className="items-start px-2">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-white" style={{ background: color }}>
                    <Icon className="h-3 w-3" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2 text-[13px]">
                      <span className="font-semibold tabular-nums">
                        {stop.year ?? '—'}
                        {stop.endYear ? `–${stop.endYear}` : ''}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {type ? eventTypeName(t, type) : t(`atlas.kind.${stop.kind}`)}
                      </span>
                    </span>
                    <span className="block truncate text-[13px]">{stop.place}</span>
                    {detail && detail !== type && (
                      <span className="block truncate text-xs text-muted-foreground">{detail}</span>
                    )}
                  </span>
                </ListRow>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="p-4 text-center text-[13px] text-muted-foreground">{t('atlas.noPlaces')}</p>
      )}
    </FloatingPanel>
  )
}
