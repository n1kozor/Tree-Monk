import { useEffect, useRef, useState } from 'react'
import { CircleCheck, Download, LogIn } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { FsSolutionBadge, FsTrademarkNotice, FsWorksWithHeader } from '@/components/common/FsBrand'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/label'
import { Notice } from '@/components/ui/notice'
import { Segmented } from '@/components/ui/segmented'
import { Select } from '@/components/ui/select'
import { SliderRow } from '@/components/ui/slider'
import { useFsAccount } from '@/hooks/useFsAccount'
import { setFsMode } from '@/lib/fsMode'
import { formatNumber } from '@/lib/utils'
import { useAppStore } from '@/store/useAppStore'
import {
  DEFAULT_ASCEND,
  DEFAULT_COLLATERAL,
  DEFAULT_DESCEND,
  DEFAULT_IMPORT_PERSONS,
  MAX_ASCEND,
  MAX_COLLATERAL,
  MAX_DESCEND,
  MAX_IMPORT_PERSONS
} from '@shared/familysearch'

interface Scope {
  /** Generations of ancestors, of descendants, and of side branches. */
  ascend: number
  childrenDepth: number
  depth: number
  maxPersons: number
}

const RECOMMENDED: Scope = {
  ascend: DEFAULT_ASCEND,
  childrenDepth: DEFAULT_DESCEND,
  depth: DEFAULT_COLLATERAL,
  maxPersons: DEFAULT_IMPORT_PERSONS
}

/** Persons per second used for the time hint. Deliberately the CONSERVATIVE figure
 *  from the old fixed pacing: the scheduler speeds itself up while the server allows
 *  it, so a real import tends to beat this estimate rather than miss it. */
const PERSONS_PER_SECOND = 2.5

const sumOfPowers = (base: number, upTo: number): number =>
  Array.from({ length: upTo }, (_, i) => base ** (i + 1)).reduce((sum, power) => sum + power, 0)

/**
 * Order-of-magnitude estimate of how many people a scope will pull in. Real trees are
 * uneven, but it is enough to tell "a few dozen" apart from "far past the limit".
 * Two parents per generation is the most there can be; real lines end and repeat, so
 * 1.5 is closer to the data. Each level of side branches roughly triples what every
 * ancestor brings along (siblings, their children, cousins…).
 */
function estimatePeople({ ascend, childrenDepth, depth }: Scope): number {
  return Math.round(1 + sumOfPowers(1.5, ascend) * 3.2 ** depth + sumOfPowers(2.2, childrenDepth))
}

type RootCheck = { status: 'idle' | 'checking' | 'notfound' } | { status: 'found'; name?: string; lifespan?: string }

/** Tells who a FamilySearch id belongs to, a moment after it was typed in. */
function useRootCheck(id: string, treeId: string): RootCheck {
  const [check, setCheck] = useState<RootCheck>({ status: 'idle' })
  useEffect(() => {
    if (!id) return setCheck({ status: 'idle' })
    setCheck({ status: 'checking' })
    let current = true
    const timer = setTimeout(() => {
      void window.api.familysearch.lookupPerson(id, treeId).then((found) => {
        if (current) setCheck(found.found ? { ...found, status: 'found' } : { status: 'notfound' })
      })
    }, 500)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [id, treeId])
  return check
}

/**
 * Where a FamilySearch tree begins: signing in on FamilySearch's own page (in the
 * system browser, so the password is never seen here), then choosing how much of the
 * tree to fetch.
 */
export function FamilySearchDialog({
  open,
  onOpenChange,
  mandatory = false
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** At the start of a new tree: it cannot be closed onto an empty page — the choice is
   *  to import, or to go on without FamilySearch. */
  mandatory?: boolean
}): JSX.Element {
  const { t } = useTranslation()
  const { configured = true, signedIn = false, busy, signIn, signOut } = useFsAccount()
  const [scope, setScope] = useState(RECOMMENDED)
  const [trees, setTrees] = useState<Awaited<ReturnType<typeof window.api.familysearch.listTrees>>>([])
  const [treeId, setTreeId] = useState('GLOBAL')
  const [rootId, setRootId] = useState('')
  const root = useRootCheck(rootId.trim(), treeId)
  /** One stop before the import: what arrives when, so that nobody takes the missing
   *  photos of a half-done tree for a fault. */
  const [confirming, setConfirming] = useState(false)
  const [probing, setProbing] = useState(false)
  const leaving = useRef(false)

  useEffect(() => {
    if (open && signedIn) void window.api.familysearch.listTrees().then(setTrees)
  }, [open, signedIn])

  const goOnWithout = (): void => {
    setFsMode(false)
    leaving.current = true
    onOpenChange(false)
  }
  const locked = (): boolean => busy || (mandatory && !leaving.current)

  // FamilySearch's own /platform/throttled answers "too many requests" on purpose: it
  // shows that the program waits as long as it is told to, and then gets through.
  const testConnection = async (): Promise<void> => {
    setProbing(true)
    try {
      const result = await window.api.familysearch.throttleProbe()
      if (!result.ok) throw result
      toast.success(
        t('fs.probeOk', {
          seconds: (result.waitedMs / 1000).toFixed(1),
          attempts: result.attempts,
          concurrency: result.pace.concurrency,
          spacing: result.pace.spacingMs
        })
      )
    } catch (failure) {
      toast.error(t('fs.probeFail', { status: (failure as { status?: number }).status ?? 0 }))
    } finally {
      setProbing(false)
    }
  }

  // Runs in the background, so it goes on after the dialog has closed; the tree grows
  // on its page meanwhile.
  const startImport = (): void => {
    const { startFsImport, setView } = useAppStore.getState()
    setFsMode(true)
    void startFsImport({ ...scope, treeId, root: rootId.trim() || undefined })
    setView('tree')
    setConfirming(false)
    onOpenChange(false)
  }

  const slider = (key: keyof Scope, min: number, max: number, label: string, help: string, step = 1): JSX.Element => (
    <div className="space-y-1 px-4 py-3">
      <SliderRow
        label={
          <span className="flex items-center gap-2 text-[13px] text-foreground">
            {label}
            {key === 'depth' && scope.depth === DEFAULT_COLLATERAL && <Badge tone="brand">{t('fs.recommended')}</Badge>}
            {key === 'depth' && scope.depth > DEFAULT_COLLATERAL && <Badge tone="time">{t('fs.sideBadge')}</Badge>}
          </span>
        }
        value={scope[key]}
        min={min}
        max={max}
        step={step}
        format={(value) => formatNumber(value)}
        onChange={(value) => setScope({ ...scope, [key]: value })}
      />
      <p className="text-xs leading-4 text-muted-foreground">{help}</p>
    </div>
  )

  const people = estimatePeople(scope)
  const minutes = Math.max(1, Math.round(Math.min(people, scope.maxPersons) / PERSONS_PER_SECOND / 60))
  const isRecommended = (Object.keys(RECOMMENDED) as (keyof Scope)[]).every((key) => scope[key] === RECOMMENDED[key])

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => (next || !locked()) && onOpenChange(next)}>
        <DialogContent
          className={signedIn ? 'flex max-w-4xl flex-col' : 'flex max-w-2xl flex-col'}
          hideClose={mandatory}
          onEscapeKeyDown={(e) => locked() && e.preventDefault()}
          onInteractOutside={(e) => locked() && e.preventDefault()}
        >
          {/* Brand guide: our own name stays the larger one, the relationship is put as
              "works with", and the official logo keeps its size and clear space. */}
          <DialogHeader title={<FsWorksWithHeader />} />

          {/* Only this part scrolls: neither the button nor the credits may leave the
              window. */}
          <div className="-mx-2 min-h-0 flex-1 space-y-4 overflow-y-auto px-2">
            {!configured ? (
              <Notice>{t('fs.noClientId')}</Notice>
            ) : !signedIn ? (
              <p className="text-sm leading-6 text-muted-foreground">{t('fs.signInHelp')}</p>
            ) : (
              <>
                <div className="flex items-center gap-2 rounded-xl bg-primary/10 py-1.5 pl-3.5 pr-1.5 text-sm">
                  <CircleCheck className="h-4 w-4 shrink-0 text-primary" />
                  <span className="flex-1 font-medium">{t('fs.connected')}</span>
                  <Button size="sm" variant="ghost" busy={probing} onClick={() => void testConnection()}>
                    {t('fs.probeBtn')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void signOut()}>
                    {t('fs.signOut')}
                  </Button>
                </div>

                <div className="grid items-start gap-5 md:grid-cols-2">
                  <div className="space-y-3">
                    <Segmented
                      fill
                      value={isRecommended ? 'recommended' : !scope.childrenDepth && !scope.depth ? 'direct' : ''}
                      onChange={(preset) =>
                        setScope(preset === 'recommended' ? RECOMMENDED : { ...scope, childrenDepth: 0, depth: 0 })
                      }
                      options={[
                        { value: 'recommended', label: t('fs.recommended') },
                        { value: 'direct', label: t('fs.directLineOnly') }
                      ]}
                    />
                    <div className="divide-y divide-border/50 rounded-2xl border border-border/70 bg-card/60">
                      {slider('ascend', 1, MAX_ASCEND, t('fs.ascLabel'), t('fs.ascHelp'))}
                      {slider('childrenDepth', 0, MAX_DESCEND, t('fs.descLabel'), t('fs.descHelp'))}
                      {slider('depth', 0, MAX_COLLATERAL, t('fs.sideLabel'), t('fs.sideHelp'))}
                      {slider(
                        'maxPersons',
                        50,
                        MAX_IMPORT_PERSONS,
                        t('fs.maxLabel'),
                        t('fs.maxHelp', { max: formatNumber(MAX_IMPORT_PERSONS) }),
                        50
                      )}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <Field label={t('fs.startPerson')} note={t('fs.startPersonHint')}>
                      <Input
                        value={rootId}
                        onChange={(e) => setRootId(e.target.value.toUpperCase())}
                        placeholder={t('fs.startPersonPlaceholder')}
                        aria-label={t('fs.startPerson')}
                        aria-invalid={root.status === 'notfound'}
                      />
                      {root.status === 'checking' && (
                        <p className="text-xs text-muted-foreground">{t('fs.startChecking')}</p>
                      )}
                      {root.status === 'found' && (
                        <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
                          <CircleCheck className="h-3.5 w-3.5" />
                          {[root.name, root.lifespan].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {root.status === 'notfound' && (
                        <p className="text-xs font-medium text-destructive">{t('fs.startNotFound')}</p>
                      )}
                    </Field>
                    {trees.length > 1 && (
                      <Field label={t('fs.chooseTree')}>
                        <Select
                          label={t('fs.chooseTree')}
                          value={treeId}
                          onChange={setTreeId}
                          options={trees.map((tree) => ({
                            value: tree.id,
                            label: tree.kind === 'global' ? t('fs.mainTree') : tree.name
                          }))}
                          className="w-full"
                        />
                      </Field>
                    )}
                    <Notice kind="info">
                      <p className="font-medium text-foreground">
                        {t('fs.estimate', {
                          people: formatNumber(Math.min(people, scope.maxPersons)),
                          count: minutes
                        })}
                      </p>
                      <p className="mt-1 text-xs leading-[1.125rem]">
                        {t('fs.estimateNote')} {t('fs.alwaysIncluded')} {t('fs.priorityNote')}
                      </p>
                    </Notice>
                    {scope.depth >= MAX_COLLATERAL && <Notice>{t('fs.warnSideMax')}</Notice>}
                    {people > scope.maxPersons && (
                      <Notice>{t('fs.warnOverCap', { max: formatNumber(scope.maxPersons) })}</Notice>
                    )}
                    {minutes >= 10 && <Notice>{t('fs.warnLong', { count: minutes })}</Notice>}
                  </div>
                </div>
              </>
            )}
          </div>

          <DialogFooter>
            {mandatory && (
              <Button variant="ghost" className="-ml-3 mr-auto text-muted-foreground" onClick={goOnWithout}>
                {t('fs.useManualInstead')}
              </Button>
            )}
            {configured && !signedIn && (
              <Button busy={busy} onClick={() => void signIn().then((ok) => ok && setFsMode(true))}>
                <LogIn />
                {t('fs.signInBtn')}
              </Button>
            )}
            {configured && signedIn && (
              <Button
                disabled={root.status === 'checking' || root.status === 'notfound'}
                onClick={() => setConfirming(true)}
              >
                <Download />
                {t('fs.importBtn')}
              </Button>
            )}
          </DialogFooter>

          {/* The programme's logo and the ownership notice it asks for, and §9: what is
              fetched may not be sold on. 44 px is above the 32 pt it must have. */}
          <div className="flex items-center gap-4 border-t border-border/50 pt-4">
            <FsSolutionBadge height={44} className="shrink-0" />
            <div className="space-y-1">
              <FsTrademarkNotice />
              <p className="text-[11px] leading-4 text-muted-foreground">{t('fs.dataResaleNotice')}</p>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t('fs.confirmTitle')}
        confirmLabel={t('fs.confirmStart')}
        destructive={false}
        onConfirm={startImport}
      >
        <ul className="list-disc space-y-1.5 pl-5">
          <li>{t('fs.confirmPhase1')}</li>
          <li>{t('fs.confirmPhase2')}</li>
          <li>{t('fs.confirmPhase3')}</li>
        </ul>
      </ConfirmDialog>
    </>
  )
}
