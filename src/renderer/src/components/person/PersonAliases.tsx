import { useMemo, useState } from 'react'
import type { TFunction } from 'i18next'
import { Tag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Alias } from '@shared/types'
import { RecordDialog } from '@/components/common/RecordDialog'
import { FactList } from '@/components/person/FactList'
import { NameFields } from '@/components/person/PersonFields'
import { AddButton } from '@/components/ui/add-button'
import { Badge } from '@/components/ui/badge'
import { SectionCard } from '@/components/ui/card'
import { FadeOut } from '@/components/ui/dialog'
import { Field } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { toastUndo } from '@/lib/toastUndo'
import { formatName } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'

/** What a name can be. A GEDCOM file may say something else; that is kept as it is. */
const KINDS = ['married', 'birth', 'aka', 'nickname', 'religious']

const kindName = (t: TFunction, kind: string): string =>
  t(`aliases.kind.${kind.toLowerCase()}`, { defaultValue: kind })

function useAliases(personId: string): Alias[] {
  const all = useAppStore((s) => s.aliases)
  return useMemo(
    () => all.filter((a) => a.personId === personId).sort((a, b) => aliasName(a).localeCompare(aliasName(b))),
    [all, personId]
  )
}

const aliasName = (a: Pick<Alias, 'givenName' | 'surname'>): string => formatName(a.givenName, a.surname)

/** The name they were born with and the one they got by marriage, if they are known. */
export function useOtherNames(personId: string): string[] {
  const { t } = useTranslation()
  const list = useAliases(personId)
  const named = (kind: string): string => {
    const alias = list.find((a) => a.kind?.toLowerCase() === kind)
    return alias ? aliasName(alias) : ''
  }
  const born = named('birth')
  const married = named('married')
  return [
    ...(born ? [t('aliases.neeLine', { name: born })] : []),
    ...(married ? [t('aliases.marriedLine', { name: married })] : [])
  ]
}

function AliasDialog({
  personId,
  alias,
  onClose
}: {
  personId: string
  alias?: Alias
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const refresh = useAppStore((s) => s.refreshAliases)
  const stored = alias?.kind ?? ''
  const usual = !stored || KINDS.includes(stored.toLowerCase())
  const [kind, setKind] = useState(usual ? stored.toLowerCase() : stored)
  const [given, setGiven] = useState(alias?.givenName ?? '')
  const [surname, setSurname] = useState(alias?.surname ?? '')

  const save = async (): Promise<void> => {
    await window.api.aliases.create(personId, {
      givenName: given.trim(),
      surname: surname.trim(),
      kind: kind || null,
      note: alias?.note ?? null
    })
    if (alias) await window.api.aliases.remove(alias.id)
    await refresh()
  }
  const remove = async ({ id, personId: _, ...content }: Alias): Promise<void> => {
    await window.api.aliases.remove(id)
    await refresh()
    toastUndo(t('common.deleted', { name: aliasName(content) }), () =>
      window.api.aliases.create(personId, content).then(refresh)
    )
  }

  return (
    <RecordDialog
      icon={Tag}
      title={t(alias ? 'aliases.edit' : 'aliases.addTitle')}
      valid={!!given.trim() || !!surname.trim()}
      onSave={save}
      onDelete={alias && (() => remove(alias))}
      onClose={onClose}
    >
      <Field label={t('aliases.kindLabel')}>
        <Select
          className="w-full"
          label={t('aliases.kindLabel')}
          value={kind}
          onChange={setKind}
          options={[
            ...(usual ? KINDS : [stored, ...KINDS]).map((value) => ({ value, label: kindName(t, value) })),
            { value: '', label: t('aliases.kind.plain') }
          ]}
        />
      </Field>
      <NameFields autoFocus given={given} surname={surname} onGiven={setGiven} onSurname={setSurname} />
    </RecordDialog>
  )
}

/** The other names somebody is found under: by marriage, by birth, as they were called. */
export function PersonAliases({ personId }: { personId: string }): JSX.Element {
  const { t } = useTranslation()
  const list = useAliases(personId)
  const [editing, setEditing] = useState<Alias | 'new' | null>(null)
  return (
    <>
      <SectionCard
        icon={Tag}
        title={t('person.aliases')}
        note={!list.length && t('aliases.hint')}
        aside={
          <AddButton title={t('aliases.addTitle')} onClick={() => setEditing('new')}>
            {t('common.add')}
          </AddButton>
        }
        bodyClassName="px-2 pb-2"
      >
        {list.length > 0 && (
          <FactList items={list} onOpen={setEditing}>
            {(a) => (
              <span className="flex items-center gap-3">
                <span className="min-w-0 flex-1 font-medium">{aliasName(a) || '—'}</span>
                {a.kind && <Badge>{kindName(t, a.kind)}</Badge>}
              </span>
            )}
          </FactList>
        )}
      </SectionCard>
      <FadeOut>
        {editing && (
          <AliasDialog
            personId={personId}
            alias={editing === 'new' ? undefined : editing}
            onClose={() => setEditing(null)}
          />
        )}
      </FadeOut>
    </>
  )
}
