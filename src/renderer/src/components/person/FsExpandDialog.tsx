import { useState } from 'react'
import { Network } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { Notice } from '@/components/ui/notice'
import { useAppStore } from '@/store/useAppStore'

function Amount({
  label,
  value,
  min = 0,
  max,
  step,
  onChange
}: {
  label: string
  value: number
  min?: number
  max: number
  step?: number
  onChange: (value: number) => void
}): JSX.Element {
  return (
    <Field label={label}>
      <Input
        type="number"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || min)))}
      />
    </Field>
  )
}

/** Fetches the family around somebody from FamilySearch, while one goes on working. The
 *  person the tree starts from stays who they are. */
export function FsExpandDialog({
  name,
  fid,
  onClose
}: {
  name: string
  fid: string
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const startFsImport = useAppStore((s) => s.startFsImport)
  const [ascend, setAscend] = useState(3)
  const [descend, setDescend] = useState(2)
  const [maxPersons, setMaxPersons] = useState(2000)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader icon={Network} title={t('fsExpand.title', { name })} note={t('fsExpand.intro', { name })} />
        <div className="grid grid-cols-2 items-end gap-3">
          <Amount label={t('fs.generations')} value={ascend} max={99} onChange={setAscend} />
          <Amount label={t('fs.descendGenerations')} value={descend} max={99} onChange={setDescend} />
        </div>
        <Amount
          label={t('fs.maxPersons')}
          value={maxPersons}
          min={1}
          max={100_000}
          step={500}
          onChange={setMaxPersons}
        />
        <Notice kind="info">
          <p>{t('fs.ancExplain', { n: ascend })}</p>
          <p>{t('fs.descExplain', { n: descend })}</p>
          <p className="font-medium text-foreground">{t('fsExpand.keepsRoot')}</p>
        </Notice>
        {(ascend >= 7 || descend >= 5) && <Notice>{t('fs.depthWarning', { max: maxPersons })}</Notice>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={() => {
              void startFsImport({ ascend, childrenDepth: descend, root: fid, maxPersons, keepRoot: true })
              onClose()
            }}
          >
            <Network />
            {t('fsExpand.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
