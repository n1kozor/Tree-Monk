import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MapPin, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ListRow } from '@/components/ui/list-row'

type Place = Awaited<ReturnType<typeof window.api.geo.search>>[number]

/** Looks a place up. Asks only when told to: the map service (Nominatim) does not
 *  allow asking at every letter. */
export function PlaceFinder({ onPick }: { onPick: (place: Place) => void }): JSX.Element {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<Place[] | null>(null)
  const ready = query.trim().length >= 3

  const search = async (): Promise<void> => {
    setBusy(true)
    setFound(await window.api.geo.search(query.trim()).catch(() => []))
    setBusy(false)
  }

  return (
    <>
      <form
        className="flex gap-1.5 p-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready && !busy) void search()
        }}
      >
        <Input
          autoFocus
          value={query}
          placeholder={t('board.mapSearchPlaceholder')}
          onChange={(e) => {
            setQuery(e.target.value)
            setFound(null)
          }}
        />
        <Button type="submit" size="icon" variant="outline" busy={busy} disabled={!ready} title={t('geo.searchBtn')}>
          <Search />
        </Button>
      </form>
      {found && (
        <div className="max-h-72 overflow-y-auto border-t border-border/60 p-1.5">
          {found.slice(0, 20).map((place, i) => (
            <ListRow key={i} onClick={() => onPick(place)}>
              <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0">{place.name}</span>
            </ListRow>
          ))}
          {!found.length && <p className="px-3 py-4 text-center text-[13px] text-muted-foreground">{t('board.noPlace')}</p>}
        </div>
      )}
    </>
  )
}
