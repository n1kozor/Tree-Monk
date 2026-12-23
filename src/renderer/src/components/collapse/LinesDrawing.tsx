import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { BOX_HEIGHT, BOX_WIDTH, PersonBox } from '@/components/common/PersonBox'
import { PanZoom } from '@/components/tree/PanZoom'
import { Badge } from '@/components/ui/badge'
import { convergingLines } from '@/lib/convergingLines'
import { sosaPath, type CollapsedAncestor, type ParentLink } from '@/lib/pedigreeCollapse'
import { useAppStore } from '@/store/useAppStore'

const LOOK = { width: BOX_WIDTH, height: BOX_HEIGHT, gapX: 24, gapY: 44 }

const FATHER = 'stroke-teal-500'
const MOTHER = 'stroke-rose-400'

/** Every line that leads from the root up to an ancestor of several places; where the
 *  lines part and meet again is the pedigree collapse. */
export function LinesDrawing({
  rootId,
  ancestor,
  parents
}: {
  rootId: string
  ancestor: CollapsedAncestor
  parents: Map<string, ParentLink>
}): JSX.Element {
  const { t } = useTranslation()
  const peopleById = useAppStore((s) => s.peopleById)
  const { boxes, steps, width, height } = useMemo(() => {
    // As in a pedigree: the father's side is on the left, at every fork.
    const places = ancestor.occurrences.map((o) => o.sosa)
    places.sort((a, b) => (a.toString(2) < b.toString(2) ? -1 : 1))
    return convergingLines(
      places.map((sosa) => sosaPath(rootId, sosa, parents)),
      LOOK
    )
  }, [rootId, ancestor, parents])

  return (
    <div className="relative h-full">
      <PanZoom
        fitKey={`${rootId}:${ancestor.personId}`}
        contentWidth={width}
        contentHeight={height}
        inset={{ top: 24, bottom: 64 }}
      >
        <div className="relative" style={{ width, height }}>
          <svg className="absolute inset-0 overflow-visible" width={width} height={height} fill="none" strokeWidth={2.5}>
            {steps.map(({ from, to, d }) => (
              <path key={`${from}>${to}`} d={d} className={parents.get(from)?.father === to ? FATHER : MOTHER} />
            ))}
          </svg>
          {boxes.map(({ id, x, y }) => {
            const person = peopleById.get(id)
            const repeated = id === ancestor.personId
            return (
              person && (
                <PersonBox key={id} person={person} x={x} y={y} main={repeated || id === rootId}>
                  {repeated && (
                    <Badge tone="brand" className="mr-2.5">
                      ×{ancestor.count}
                    </Badge>
                  )}
                </PersonBox>
              )
            )
          })}
        </div>
      </PanZoom>
      <ul className="glass-subtle pointer-events-none absolute bottom-4 left-0 flex h-8 items-center gap-4 rounded-xl px-3 text-xs">
        {[
          { colour: FATHER, label: t('collapse.legendFather') },
          { colour: MOTHER, label: t('collapse.legendMother') }
        ].map(({ colour, label }) => (
          <li key={colour} className="flex items-center gap-2">
            <svg className={colour} width={18} height={3} strokeWidth={3} strokeLinecap="round">
              <path d="M 2 1.5 H 16" />
            </svg>
            {label}
          </li>
        ))}
      </ul>
    </div>
  )
}
