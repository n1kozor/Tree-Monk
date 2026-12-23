import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

/** The twelve months as the chosen language writes them. */
export function useMonthNames(): Record<'short' | 'long', string[]> {
  const { i18n } = useTranslation()
  return useMemo(() => {
    const names = (month: 'short' | 'long'): string[] => {
      const format = new Intl.DateTimeFormat(i18n.language, { month })
      return Array.from({ length: 12 }, (_, i) => format.format(new Date(2000, i, 1)))
    }
    return { short: names('short'), long: names('long') }
  }, [i18n.language])
}
