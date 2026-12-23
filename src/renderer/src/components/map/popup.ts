import { Popup, type LngLatLike, type Map as MapLibre } from 'maplibre-gl'

export interface PopupRow {
  color: string
  text: string
  onClick?: () => void
}

/** Enough for a whole village; the list scrolls. */
const MAX_ROWS = 200

function element(tag: string, className: string, text = ''): HTMLElement {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = text
  return el
}

/** Who or what is at a spot of the map. */
export function openPopup(map: MapLibre, at: LngLatLike, title: string, rows: readonly PopupRow[]): void {
  const box = element('div', 'space-y-1')
  box.append(element('p', 'px-1.5 text-[13px] font-semibold', title))
  for (const { color, text, onClick } of rows.slice(0, MAX_ROWS)) {
    const row = element(
      onClick ? 'button' : 'div',
      `flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-xs${onClick ? ' hover:bg-accent' : ''}`
    )
    const dot = element('span', 'h-2 w-2 shrink-0 rounded-full')
    dot.style.background = color
    row.append(dot, element('span', 'truncate', text))
    row.onclick = onClick ?? null
    box.append(row)
  }
  if (rows.length > MAX_ROWS)
    box.append(element('p', 'px-1.5 text-xs text-muted-foreground', `+${rows.length - MAX_ROWS}`))
  new Popup({ closeButton: false, maxWidth: '280px', className: 'tm-map-popup' })
    .setLngLat(at)
    .setDOMContent(box)
    .addTo(map)
}
