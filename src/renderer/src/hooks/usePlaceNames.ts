import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { canonicalizeCountryInPlace } from '@shared/placeNormalize'
import { useAppStore } from '@/store/useAppStore'

/**
 * The one spelling each place is counted under: its name in the gazetteer, with
 * the country in the user's language. Records keep the text as it was written.
 */
export function usePlaceNames(): (raw: string) => string {
  const { i18n } = useTranslation()
  const people = useAppStore((s) => s.people)
  const [listed, setListed] = useState<ReadonlyMap<string, string>>(new Map())

  useEffect(() => {
    let stale = false
    window.api.geo
      .listPlaces()
      .then((rows) => {
        if (!stale) setListed(new Map(rows.map((r) => [r.name, r.canonical || r.name])))
      })
      .catch(() => undefined) // without the gazetteer, the raw texts are grouped
    return () => {
      stale = true
    }
  }, [people])

  return useMemo(() => {
    const known = new Map<string, string>()
    return (raw) => {
      let name = known.get(raw)
      if (name === undefined) {
        name = canonicalizeCountryInPlace(listed.get(raw) ?? raw, i18n.language)
        known.set(raw, name)
      }
      return name
    }
  }, [listed, i18n.language])
}
