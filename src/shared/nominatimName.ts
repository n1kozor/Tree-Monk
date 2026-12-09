/**
 * Concise canonical place name from a Nominatim hit's structured address,
 * instead of the raw display_name with every administrative layer:
 *
 *   "Szilvásvárad, Bélapátfalvai járás, Heves vármegye, Észak-Magyarország,
 *    Alföld és Észak, 3348, Magyarország"
 *      → "Szilvásvárad, Heves vármegye, Magyarország"
 *
 *   "Rockford, Rockford Township, Winnebago County, Illinois, 61101,
 *    United States"
 *      → "Rockford, Winnebago County, Illinois, United States"
 *
 * Kept: the feature itself (street, district: the display_name's first
 * segment), the settlement, the county, the state / province and the country.
 * Dropped: townships and districts (járás, Nominatim's `municipality` in
 * Hungary), postcodes, and statistical regions.
 *
 * The state is a real part of the address in most countries: Illinois, Ontario,
 * Bavaria, a Polish voivodeship. A US place without its state is ambiguous, and
 * the bulk geocoder could not match "…, Illinois, …" against a name that
 * dropped it. In a few countries, though, Nominatim's `state` is only a
 * statistical region that no address or record ever names ("Great Plain and
 * North" in Hungary). There it is kept only as the fallback when no county is
 * known, as before.
 *
 * Without address details the raw display_name is returned unchanged.
 */

/** Countries (ISO 3166-1 alpha-2, lower case) whose Nominatim `state` is a
 *  statistical region, not an address level. */
const STATISTICAL_STATE = new Set(['hu', 'fi'])

export function conciseNominatimName(displayName: string, address?: Record<string, string> | null): string {
  const a = address
  if (!a) return displayName
  const first = (displayName.split(',')[0] ?? '').trim()
  const settlement = a.city ?? a.town ?? a.village ?? a.hamlet ?? null
  const county = a.county ?? null
  const state = a.state ?? null
  const admin = STATISTICAL_STATE.has((a.country_code ?? '').toLowerCase())
    ? [county ?? state]
    : [county, state]
  const parts: string[] = []
  for (const p of [first, settlement, ...admin, a.country ?? null]) {
    const t = (p ?? '').trim()
    if (t && !parts.includes(t)) parts.push(t)
  }
  return parts.join(', ') || displayName
}
