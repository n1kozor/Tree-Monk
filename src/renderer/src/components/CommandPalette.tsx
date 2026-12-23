import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Save, Search, Settings, Sparkles, Upload, UserPlus, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { PersonAvatar } from '@/components/common/PersonAvatar'
import { Dialog, DialogContent, DialogHeader } from '@/components/ui/dialog'
import { isWeb } from '@/lib/demo'
import { childPlace, takePlace } from '@/lib/familyEdits'
import { isFsMode } from '@/lib/fsMode'
import { importGedcom } from '@/lib/importGedcom'
import { norm } from '@/lib/nameMatch'
import { aliasMap, personScore } from '@/lib/personSearch'
import { openSettings } from '@/lib/settingsNav'
import { cn, fullName, lifeYears } from '@/lib/utils'
import { NAV_VIEWS, VIEW_META } from '@/lib/viewMeta'
import { useAppStore } from '@/store/useAppStore'
import type { Person } from '@shared/types'

interface Command {
  id: string
  label: string
  icon?: LucideIcon
  person?: Person
  run: () => void
}

const PEOPLE_SHOWN = 40

/** How well a command answers what was typed; its letters in the same order will do. */
function fit(typed: string, label: string): number {
  const [query, text] = [norm(typed), norm(label)]
  if (!query) return 1
  if (text.includes(query)) return text.startsWith(query) ? 3 : 2
  let found = 0
  for (const letter of text) if (letter === query[found]) found++
  return found === query.length ? 1 : 0
}

/** Ctrl+K: every page, the commonest actions and everybody in the tree, by typing a
 *  few letters. */
export function CommandPalette(): JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      setOpen((was) => !was)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent hideClose className="mt-[12vh] block max-w-xl overflow-hidden p-0">
        <DialogHeader title={t('cmd.placeholder')} className="sr-only" />
        <Commands onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

function Commands({ onDone }: { onDone: () => void }): JSX.Element {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const people = useAppStore((s) => s.people)
  const aliases = useAppStore((s) => s.aliases)

  const groups = useMemo(() => {
    const { peopleById, selectedPersonId, setView, focusPersonTree } = useAppStore.getState()
    const typed = query.trim()

    const pages: Command[] = NAV_VIEWS.map((view) => ({
      id: view,
      label: t(VIEW_META[view].labelKey),
      icon: VIEW_META[view].icon,
      run: () => setView(view)
    }))
    pages.push({ id: 'settings', label: t('nav.settings'), icon: Settings, run: () => setView('settings') })
    if (!isWeb()) {
      pages.push({ id: 'news', label: t('nav.changelog'), icon: Sparkles, run: () => openSettings('news') })
    }

    const actions: Command[] = []
    const selected = selectedPersonId ? peopleById.get(selectedPersonId) : undefined
    if (selected) {
      actions.push({
        id: 'add-child',
        label: t('cmd.addChildTo', { name: fullName(selected) }),
        icon: UserPlus,
        run: () => void addChild(selected)
      })
    }
    if (!isFsMode()) {
      actions.push({ id: 'import', label: t('cmd.importGedcom'), icon: Upload, run: () => void importGedcom(t) })
    }
    actions.push(
      {
        id: 'export',
        label: t('cmd.exportGedcom'),
        icon: Download,
        run: () =>
          void window.api.gedcom
            .export()
            .then((saved) => saved && toast.success(t('gedcom.exported', { path: saved.path })))
      },
      {
        id: 'backup',
        label: t('cmd.backup'),
        icon: Save,
        run: () =>
          void window.api.backup
            .create()
            .then((saved) => saved && toast.success(t('settings.backupDone', { path: saved.path })))
      }
    )

    const ranked = (commands: Command[]): { command: Command; score: number }[] =>
      commands
        .map((command) => ({ command, score: fit(typed, command.label) }))
        .filter(({ score }) => score > 0)
        .sort((a, b) => b.score - a.score)
    const otherNames = aliasMap(aliases)
    const persons: { command: Command; score: number }[] = !typed
      ? []
      : people
          .map((person) => ({ person, score: personScore(person, otherNames.get(person.id) ?? [], typed) }))
          .filter(({ score }) => score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, PEOPLE_SHOWN)
          .map(({ person, score }) => ({
            score,
            command: { id: person.id, label: fullName(person), person, run: () => focusPersonTree(person.id) }
          }))

    let index = 0
    return [
      { title: t('cmd.pages'), rows: ranked(pages) },
      { title: t('cmd.actions'), rows: ranked(actions) },
      { title: t('nav.people'), rows: persons }
    ]
      .filter(({ rows }) => rows.length > 0)
      .sort((a, b) => b.rows[0].score - a.rows[0].score)
      .map(({ title, rows }) => ({ title, rows: rows.map(({ command }) => ({ command, index: index++ })) }))
  }, [query, people, aliases, t])
  const commands = groups.flatMap(({ rows }) => rows.map(({ command }) => command))

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const run = (command: Command | undefined): void => {
    if (!command) return
    onDone()
    command.run()
  }
  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'ArrowDown') setActive(Math.min(commands.length - 1, active + 1))
    else if (e.key === 'ArrowUp') setActive(Math.max(0, active - 1))
    else if (e.key === 'Enter') run(commands[active])
    else return
    e.preventDefault()
  }

  return (
    <>
      <div className="flex items-center gap-3 border-b border-border/50 px-5">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          placeholder={t('cmd.placeholder')}
          aria-label={t('cmd.placeholder')}
          className="h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div ref={listRef} role="listbox" aria-label={t('cmd.placeholder')} className="max-h-[55vh] overflow-y-auto p-2">
        {commands.length === 0 && (
          <p className="px-3 py-8 text-center text-sm text-muted-foreground">{t('cmd.empty')}</p>
        )}
        {groups.map(({ title, rows }) => (
          <div key={title} role="group" aria-label={title} className="pb-1.5">
            <p className="tm-heading px-3 pb-1 pt-2">{title}</p>
            {rows.map(({ command, index }) => {
              const { id, label, person, icon: Icon } = command
              return (
                <button
                  key={id}
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  onMouseMove={() => index !== active && setActive(index)}
                  onClick={() => run(command)}
                  className={cn(
                    'flex h-9 w-full items-center gap-3 rounded-lg px-3 text-left text-sm',
                    index === active && 'bg-accent'
                  )}
                >
                  {person && <PersonAvatar personId={id} name={label} sex={person.sex} className="-ml-1 h-6 w-6 text-[10px]" />}
                  {Icon && <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1 truncate">{label}</span>
                  {person && (
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{lifeYears(person)}</span>
                  )}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </>
  )
}

/** A child still without a name, into the first family of the parent, and opened so
 *  that the name can be typed in. */
async function addChild(parent: Person): Promise<void> {
  const { families, selectPerson } = useAppStore.getState()
  const child = await window.api.people.create({ givenName: '', surname: parent.surname })
  const family = families.find((f) => f.husbandId === parent.id || f.wifeId === parent.id)
  await takePlace(childPlace(parent, family), child.id)
  selectPerson(child.id)
}
