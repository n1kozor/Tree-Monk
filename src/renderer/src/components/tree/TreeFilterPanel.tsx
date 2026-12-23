import { useTranslation } from 'react-i18next'
import { YearRange } from '@/components/common/filters'
import { SuggestInput } from '@/components/common/SuggestInput'
import { FloatingPanel, PanelGroup } from '@/components/layout/Canvas'
import { nameOrder } from '@/components/person/PersonFields'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/label'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import type { ColorBy, ColoringLegendItem } from '@/lib/customColor'
import type { TreeFilter } from '@/lib/treeFilter'

const COLOR_BYS: readonly ColorBy[] = ['none', 'sex', 'century', 'surname', 'place']

/** Whom to light up in the tree, and what the colour of a card says. */
export function TreeFilterPanel({
  filter,
  onFilter,
  onClear,
  found,
  colorBy,
  onColorBy,
  legend,
  onClose
}: {
  filter: TreeFilter
  onFilter: (filter: TreeFilter) => void
  onClear: () => void
  /** How many it lights up; undefined while nothing is asked for. */
  found?: number
  colorBy: ColorBy
  onColorBy: (by: ColorBy) => void
  legend: readonly ColoringLegendItem[]
  onClose: () => void
}): JSX.Element {
  const { t, i18n } = useTranslation()
  const set = (patch: Partial<TreeFilter>): void => onFilter({ ...filter, ...patch })
  return (
    <FloatingPanel
      side="left"
      title={t('tree.filter')}
      onClose={onClose}
      data-testid="tree-filter"
      actions={
        found !== undefined && (
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onClear}>
            {t('people.clear')}
          </Button>
        )
      }
    >
      <PanelGroup>
        <div className="grid grid-cols-2 gap-2">
          {nameOrder(i18n.language).map((name) => (
            <SuggestInput
              key={name}
              from={name}
              lastWord={name === 'given'}
              value={filter[name]}
              onValueChange={(value) => set({ [name]: value })}
              placeholder={t(name === 'surname' ? 'person.surname' : 'person.givenName')}
            />
          ))}
        </div>
        <SuggestInput
          from="place"
          value={filter.place}
          onValueChange={(place) => set({ place })}
          placeholder={t('tree.customPlace')}
        />
        <SuggestInput
          from="occupation"
          value={filter.occupation}
          onValueChange={(occupation) => set({ occupation })}
          placeholder={t('person.occupation')}
        />
        <Field label={t('person.birth')}>
          <YearRange
            from={filter.from}
            to={filter.to}
            onChange={set}
            fromLabel={t('people.bornFrom')}
            toLabel={t('people.bornTo')}
          />
        </Field>
        <Segmented
          fill
          aria-label={t('person.sex')}
          value={filter.sex}
          onChange={(sex) => set({ sex })}
          options={[
            { value: '', label: t('people.anySex') },
            { value: 'M', label: t('person.male') },
            { value: 'F', label: t('person.female') }
          ]}
        />
        {found !== undefined && (
          <p role="status" className="text-[13px] font-medium">
            {t('people.results', { count: found })}
          </p>
        )}
      </PanelGroup>
      <PanelGroup title={t('tree.custom.colorBy')}>
        <Select
          className="w-full"
          label={t('tree.custom.colorBy')}
          value={colorBy}
          onChange={onColorBy}
          options={COLOR_BYS.map((value) => ({ value, label: t(`tree.custom.by.${value}`) }))}
        />
        {legend.length > 0 && (
          <ul className="space-y-1.5">
            {legend.map(({ label, color }) => (
              <li key={label + color} className="flex items-center gap-2 text-[13px]">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                <span className="truncate">{label}</span>
              </li>
            ))}
          </ul>
        )}
      </PanelGroup>
    </FloatingPanel>
  )
}
