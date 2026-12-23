import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Sprout } from 'lucide-react'
import { DateInput } from '@/components/common/DateInput'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { PlaceInput } from '@/components/common/PlaceInput'
import { NameFields, SexField } from '@/components/person/PersonFields'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Field } from '@/components/ui/label'
import { StepBar } from '@/components/ui/step-bar'
import { useDatePlaceholder } from '@/hooks/useDateFormat'
import { fullName, lifeYears } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import { normalizeDate } from '@shared/dates'
import type { Person, Sex } from '@shared/types'

/** Starts an empty tree: its first person, usually oneself, whom it is then built around. */
export function FirstPersonWizard({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}): JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" data-testid="first-person-wizard">
        <Steps onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function Steps({ onClose }: { onClose: () => void }): JSX.Element {
  const { t } = useTranslation()
  const datePlaceholder = useDatePlaceholder()
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [given, setGiven] = useState('')
  const [surname, setSurname] = useState('')
  const [sex, setSex] = useState<Sex>('U')
  const [birthDate, setBirthDate] = useState('')
  const [birthPlace, setBirthPlace] = useState('')
  const [created, setCreated] = useState<Person | null>(null)
  const [busy, setBusy] = useState(false)
  const nameless = !given.trim() && !surname.trim()

  const create = async (): Promise<void> => {
    setBusy(true)
    try {
      const person = await window.api.people.create({
        givenName: given.trim(),
        surname: surname.trim(),
        sex,
        birthDate: normalizeDate(birthDate) || null,
        birthPlace: birthPlace.trim() || null
      })
      const { refreshAll, setDefaultRoot, focusPersonTree } = useAppStore.getState()
      await refreshAll()
      // The very first person IS the tree's starting person ("me").
      await setDefaultRoot(person.id)
      focusPersonTree(person.id)
      setCreated(person)
      setStep(3)
    } finally {
      setBusy(false)
    }
  }

  const about = { 1: 'firstPerson.step1Desc', 2: 'firstPerson.step2Desc', 3: 'firstPerson.doneBody' }[step]
  return (
    <>
      <DialogHeader icon={Sprout} title={t(step === 3 ? 'firstPerson.doneTitle' : 'firstPerson.cta')} note={t(about)} />

      <StepBar step={step} of={3} />

      {step === 1 && (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!nameless) setStep(2)
          }}
        >
          <NameFields autoFocus given={given} surname={surname} onGiven={setGiven} onSurname={setSurname} />
          <SexField value={sex} onChange={setSex} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('firstPerson.cancel')}
            </Button>
            <Button type="submit" disabled={nameless} data-testid="first-person-next">
              {t('firstPerson.next')}
            </Button>
          </DialogFooter>
        </form>
      )}

      {step === 2 && (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void create()
          }}
        >
          <Field label={t('firstPerson.birthDate')}>
            <DateInput autoFocus value={birthDate} placeholder={datePlaceholder} onValueChange={setBirthDate} />
          </Field>
          <Field label={t('firstPerson.birthPlace')}>
            <PlaceInput value={birthPlace} onChange={setBirthPlace} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setStep(1)}>
              {t('firstPerson.back')}
            </Button>
            <Button type="submit" busy={busy} data-testid="first-person-create">
              {t('firstPerson.create')}
            </Button>
          </DialogFooter>
        </form>
      )}

      {created && (
        <>
          <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
            <PersonAvatar personId={created.id} name={fullName(created)} sex={created.sex} className="h-10 w-10" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{fullName(created)}</p>
              <p className="text-xs text-muted-foreground">{lifeYears(created)}</p>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                onClose()
                useAppStore.getState().openProfile(created.id)
              }}
              data-testid="first-person-profile"
            >
              {t('firstPerson.openProfile')}
            </Button>
            <Button onClick={onClose}>{t('firstPerson.finish')}</Button>
          </DialogFooter>
        </>
      )}
    </>
  )
}
