import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BookmarkPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

/** Keeps the query under a name; the same name again overwrites it. */
export function SaveQuery({
  name: current = '',
  disabled,
  onSave
}: {
  /** Name of the saved query that is open. */
  name?: string
  disabled: boolean
  onSave: (name: string) => Promise<void>
}): JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const name = typed.trim()
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setTyped(current)
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" disabled={disabled}>
          <BookmarkPlus />
          {t('query.save')}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="p-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (name) void onSave(name).then(() => setOpen(false))
          }}
        >
          <Input
            autoFocus
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={t('query.savePlaceholder')}
            aria-label={t('query.savePlaceholder')}
            className="w-60"
          />
          <Button type="submit" disabled={!name}>
            {t('common.save')}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  )
}
