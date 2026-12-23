import { useState } from 'react'
import { Camera, Copy, Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { Person } from '@shared/types'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { QualityRing } from '@/components/common/QualityRing'
import { useOtherNames } from '@/components/person/PersonAliases'
import { PhotoFrameDialog } from '@/components/person/PhotoFrameDialog'
import { Badge } from '@/components/ui/badge'
import { FadeOut } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useDateFormat } from '@/hooks/useDateFormat'
import { personQuality } from '@/lib/completeness'
import { isFamilySearchId } from '@/lib/familySearchSearch'
import { choosePhoto } from '@/lib/personPhoto'
import { cn, fullName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { useQualitySettings } from '@/store/useQualitySettings'

/** Their picture; a click chooses one, or sets the one there is right. */
function Photo({ person, className }: { person: Person; className: string }): JSX.Element {
  const { t } = useTranslation()
  const [framing, setFraming] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => (person.profilePhotoId ? setFraming(true) : void choosePhoto(person.id))}
        title={t(person.profilePhotoId ? 'photo.adjust' : 'person.changePhoto')}
        className={cn(
          'group relative shrink-0 overflow-hidden rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          className
        )}
      >
        <PersonAvatar personId={person.id} name={fullName(person)} sex={person.sex} className="h-full w-full" />
        <span className="absolute inset-0 grid place-items-center bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <Camera className="h-5 w-5" />
        </span>
      </button>
      <FadeOut>{framing && <PhotoFrameDialog person={person} onClose={() => setFraming(false)} />}</FadeOut>
    </>
  )
}

/** How much of the record is filled in; a click tells what is not. */
export function QualityGauge({ person, size }: { person: Person; size: number }): JSX.Element {
  const { t } = useTranslation()
  const withOccupation = useAppStore((s) => s.occupationPersonIds)
  const weights = useQualitySettings((s) => s.weights)
  const { score, missing } = personQuality(person, withOccupation, weights)
  return (
    <Popover>
      <PopoverTrigger
        title={t('quality.title')}
        className="shrink-0 rounded-full transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <QualityRing value={score} size={size} />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-2 p-4 text-[13px]">
        <p className="font-semibold">{t('quality.title')}</p>
        <p className="text-muted-foreground">{t(missing.length ? 'quality.missing' : 'quality.complete')}</p>
        {missing.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {missing.map((field) => (
              <Badge key={field}>{t(`quality.field.${field}`)}</Badge>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** Who it is: at the top of their page and of the side panel. */
export function PersonHead({ person, large }: { person: Person; large?: boolean }): JSX.Element {
  const { t } = useTranslation()
  const formatDate = useDateFormat()
  const otherNames = useOtherNames(person.id)
  const occupations = useAppStore((s) => s.occupations)
  const work = [...new Set(occupations.filter((o) => o.personId === person.id).map((o) => o.title))]
  const name = [person.namePrefix, fullName(person), person.nameSuffix].filter(Boolean).join(' ')
  const { birthDate, deathDate, callName, fsId } = person
  const gone = person.deceased || !!deathDate
  return (
    <div className="flex min-w-0 items-center gap-4">
      <Photo person={person} className={large ? 'h-16 w-16' : 'h-14 w-14'} />
      <div className="min-w-0 space-y-1">
        <h1 className={cn('truncate font-semibold leading-tight', large ? 'text-lg' : 'text-base')} title={name}>
          {name || t('common.unknown')}
          {callName && <span className="font-normal text-muted-foreground"> „{callName}”</span>}
        </h1>
        {(birthDate || deathDate || otherNames.length > 0) && (
          <p className="truncate text-xs leading-snug text-muted-foreground">
            {[
              (birthDate || deathDate) &&
                `${formatDate(birthDate) || '?'} – ${gone ? formatDate(deathDate) || '?' : ''}`.trim(),
              ...otherNames
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
        <div className="flex flex-wrap gap-1.5">
          {person.sex !== 'U' && <Badge>{t(person.sex === 'M' ? 'person.male' : 'person.female')}</Badge>}
          <Badge>{t(gone ? 'tree.deceased' : 'tree.living')}</Badge>
          {person.stillborn && <Badge>{t('person.stillborn')}</Badge>}
          {person.illegitimate && <Badge>{t('person.illegitimate')}</Badge>}
          {work.length > 0 && <Badge tone="brand">{work.join(', ')}</Badge>}
          {person.isPrivate && (
            <Badge tone="time" icon={Lock}>
              {t('person.private')}
            </Badge>
          )}
          {isFamilySearchId(fsId) && (
            <button
              type="button"
              title={t('person.copyFsId')}
              onClick={() => {
                void navigator.clipboard.writeText(fsId!)
                toast.success(t('person.fsIdCopied'))
              }}
              className="rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Badge icon={Copy} className="font-mono transition-colors hover:text-foreground">
                {fsId}
              </Badge>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
