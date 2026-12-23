import { CircleCheck, Network, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, FadeOut } from '@/components/ui/dialog'
import { isWeb } from '@/lib/demo'
import { gedcomEncodingLabel } from '@/lib/gedcomEncodingPrompt'
import { formatNumber } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

type Summary = NonNullable<ReturnType<typeof useAppStore.getState>['gedcomSummary']>

/** What a GEDCOM file has brought. It stays until it is closed: on a page that does not
 *  change, a passing message would leave one wondering whether anything happened. */
export function GedcomSummaryDialog(): JSX.Element {
  const summary = useAppStore((s) => s.gedcomSummary)
  return <FadeOut>{summary && <SummaryDialog {...summary} />}</FadeOut>
}

function SummaryDialog({
  encoding,
  families,
  people,
  peopleCreated = people,
  peopleUpdated = 0
}: Summary): JSX.Element {
  const { t } = useTranslation()
  const setSummary = useAppStore((s) => s.setGedcomSummary)
  const setView = useAppStore((s) => s.setView)
  const go = (view: 'people' | 'tree') => () => {
    setSummary(null)
    setView(view)
  }
  return (
    <Dialog open onOpenChange={() => setSummary(null)}>
      <DialogContent className="max-w-md">
        {/* Nothing goes on in the background in the browser version. */}
        <DialogHeader icon={CircleCheck} title={t('gedcom.summaryTitle')} note={!isWeb() && t('gedcom.summaryHint')} />
        <dl className="grid grid-cols-3 divide-x divide-border rounded-2xl bg-foreground/[0.04] py-4 text-center">
          {[
            [peopleCreated, 'gedcom.summaryCreated'],
            [peopleUpdated, 'gedcom.summaryUpdated'],
            [families, 'gedcom.summaryFamilies']
          ].map(([count, label]) => (
            <div key={label} className="flex flex-col-reverse px-2">
              <dt className="text-xs leading-4 text-muted-foreground">{t(label as string)}</dt>
              <dd className="text-2xl font-semibold leading-8 tabular-nums">{formatNumber(count as number)}</dd>
            </div>
          ))}
        </dl>
        {encoding && encoding !== 'utf-8' && (
          <p className="text-xs leading-4 text-muted-foreground">
            {t('gedcomEnc.usedEncoding', { name: gedcomEncodingLabel(t, encoding) })}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={go('tree')}>
            <Network />
            {t('gedcom.summaryOpenTree')}
          </Button>
          <Button onClick={go('people')}>
            <Users />
            {t('gedcom.summaryOpenPeople')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
