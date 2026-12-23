import { useTranslation } from 'react-i18next'

/** Stands where a chart would, when nothing is recorded that it could show. */
export function NoData(): JSX.Element {
  const { t } = useTranslation()
  return <p className="py-8 text-center text-[13px] text-muted-foreground">{t('stats.noData')}</p>
}
