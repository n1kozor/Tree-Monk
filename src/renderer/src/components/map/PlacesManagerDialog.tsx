import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink, Landmark, MapPin } from 'lucide-react'
import { EmptyState } from '@/components/common/EmptyState'
import { SuggestInput } from '@/components/common/SuggestInput'
import { SearchField } from '@/components/layout/Page'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { ListRow } from '@/components/ui/list-row'
import { Select } from '@/components/ui/select'
import { norm } from '@/lib/nameMatch'
import { cn } from '@/lib/utils'
import type { PlaceInfo } from '@shared/types'

/** The levels of administration, as GOV has them. */
const PLACE_TYPES = ['village', 'town', 'city', 'district', 'county', 'region', 'country', 'other'] as const

/** The place itself, what it belongs to, and so on up to the country. */
function chainOf(place: PlaceInfo, byName: ReadonlyMap<string, PlaceInfo>): PlaceInfo[] {
  const chain: PlaceInfo[] = []
  let next: PlaceInfo | undefined = place
  while (next && !chain.includes(next)) {
    chain.push(next)
    next = next.parentName ? byName.get(next.parentName) : undefined
  }
  return chain
}

/**
 * Every known place, with what it belongs to and its number in GOV
 * (gov.genealogy.net). The place names written at people and events stay as they are;
 * this is kept beside them.
 */
export function PlacesManagerDialog({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}): JSX.Element {
  const { t } = useTranslation()
  const [places, setPlaces] = useState<PlaceInfo[]>([])
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string>()

  useEffect(() => {
    if (!open) return
    void window.api.geo
      .listPlaces()
      .then((list) => setPlaces([...list].sort((a, b) => a.name.localeCompare(b.name))))
  }, [open])

  const byName = useMemo(() => new Map(places.map((p) => [p.name, p])), [places])
  const found = useMemo(() => places.filter((p) => norm(p.name).includes(norm(search))), [places, search])
  const place = selected ? byName.get(selected) : undefined
  const parents = useMemo(() => places.map((p) => p.name).filter((name) => name !== selected), [places, selected])

  /** While it is typed; {@link save} keeps it. */
  const change = (patch: Partial<PlaceInfo>): void =>
    setPlaces((all) => all.map((p) => (p.name === selected ? { ...p, ...patch } : p)))
  const save = (patch: Partial<PlaceInfo> = {}): void => {
    if (!place) return
    change(patch)
    const { placeType, parentName, govId } = { ...place, ...patch }
    void window.api.geo.setPlaceMeta(place.name, { placeType, parentName, govId })
  }

  const typeName = (type: string): string => t(`places.type.${type}`, { defaultValue: type })
  const chain = place ? chainOf(place, byName) : []

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[85vh] max-w-3xl flex-col">
        <DialogHeader icon={Landmark} title={t('places.title')} note={t('places.hint')} />

        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_18rem] gap-4">
          <div className="flex min-h-0 flex-col gap-3">
            <SearchField value={search} onChange={setSearch} className="max-w-none" />
            <ul className="tm-card min-h-0 flex-1 overflow-y-auto p-1.5">
              {found.map((p) => (
                <li key={p.name}>
                  <ListRow
                    onClick={() => setSelected(p.name)}
                    aria-pressed={p.name === selected}
                    className={cn('gap-2.5 px-2.5 py-1.5', p.name === selected && 'tm-chosen')}
                  >
                    <MapPin className="h-4 w-4 shrink-0 opacity-60" />
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {[p.placeType && typeName(p.placeType), p.govId && 'GOV'].filter(Boolean).join(' · ')}
                    </span>
                  </ListRow>
                </li>
              ))}
              {!found.length && (
                <li className="p-4 text-center text-[13px] text-muted-foreground">{t('places.none')}</li>
              )}
            </ul>
          </div>

          <div className="tm-card flex min-h-0 flex-col overflow-y-auto">
            {place ? (
              <div key={place.name} className="space-y-4 p-4">
                <div>
                  <h3 className="break-words text-sm font-semibold">{place.name}</h3>
                  <p className="text-xs tabular-nums text-muted-foreground">
                    {place.lat.toFixed(4)}, {place.lon.toFixed(4)}
                  </p>
                </div>
                <Field label={t('places.typeLabel')}>
                  <Select
                    className="w-full"
                    label={t('places.typeLabel')}
                    value={place.placeType ?? ''}
                    onChange={(type) => save({ placeType: type || null })}
                    options={[
                      { value: '', label: '—' },
                      ...PLACE_TYPES.map((type) => ({ value: type as string, label: typeName(type) }))
                    ]}
                  />
                </Field>
                <Field
                  label={t('places.parent')}
                  note={chain.length > 1 && chain.map((p) => p.name.split(',')[0].trim()).join(' → ')}
                >
                  <SuggestInput
                    from={parents}
                    value={place.parentName ?? ''}
                    onValueChange={(name) => change({ parentName: name || null })}
                    onBlur={() => save()}
                    placeholder={t('places.parentHint')}
                  />
                </Field>
                <Field label="GOV ID">
                  <div className="flex gap-2">
                    <Input
                      value={place.govId ?? ''}
                      onChange={(e) => change({ govId: e.target.value.trim() || null })}
                      onBlur={() => save()}
                      placeholder="UJKIGYJN96DL"
                      className="font-mono text-xs"
                    />
                    {place.govId && (
                      <Button
                        variant="outline"
                        size="icon"
                        className="shrink-0"
                        title="gov.genealogy.net"
                        onClick={() =>
                          void window.api.app.openExternal(`https://gov.genealogy.net/item/show/${place.govId}`)
                        }
                      >
                        <ExternalLink />
                      </Button>
                    )}
                  </div>
                </Field>
              </div>
            ) : (
              <EmptyState icon={Landmark} title={t('places.select')} />
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
