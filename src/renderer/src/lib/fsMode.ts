/**
 * FamilySearch mode: chosen at first launch (or by signing in later). Gates
 * the FS sync buttons and the session prompt.
 *
 * The mode belongs to a FAMILY TREE, not to the installation: with a
 * FamilySearch tree and a local GEDCOM tree side by side, one tree's flag must
 * never leak into the other (it used to — a local tree then asked for the
 * expired FamilySearch session). {@link isFsMode} answers false until
 * {@link fsModeReady} has bound it to the open tree, and then:
 *  1. the user's own choice FOR THIS TREE wins (start chooser, sign-in,
 *     "switch to manual");
 *  2. without one, the tree's registry kind decides: a tree imported from
 *     FamilySearch is a FamilySearch tree, everything else is local.
 * FamilySearch ids that merely arrived in a GEDCOM file (_FSFTID) do NOT make
 * a FamilySearch tree — that heuristic switched GEDCOM trees into FS mode.
 */
const LEGACY_KEY = 'tm_fs_mode'
/** Per-tree choice. A new key name on purpose: values written by the earlier
 *  per-tree attempt may carry that GEDCOM heuristic's wrong answer. */
const TREE_KEY = 'tm_tree_fs_mode'
let workspaceId: string | null = null
let treeKind: 'fs' | 'manual' | undefined
let bound = false
let binding: Promise<void> | null = null

const modeKey = (): string => (workspaceId ? `${TREE_KEY}:${workspaceId}` : LEGACY_KEY)

export function isFsMode(): boolean {
  if (!bound) return false
  const chosen = localStorage.getItem(modeKey())
  if (chosen !== null) return chosen === '1'
  return workspaceId !== null && treeKind === 'fs'
}
export function setFsMode(on: boolean): void {
  localStorage.setItem(modeKey(), on ? '1' : '0')
  window.dispatchEvent(new Event('fs-mode-changed'))
}

async function openTree(): Promise<{ id: string; kind?: 'fs' | 'manual' }> {
  const [list, active] = await Promise.all([window.api.workspaces.list(), window.api.workspaces.active()])
  return list.find((w) => w.id === active.id) ?? active
}

/**
 * After signing out. A tree that did not come from FamilySearch is a local one
 * again — otherwise it would ask for a new sign-in at every start.
 */
export async function leaveFsMode(): Promise<void> {
  const tree = await openTree().catch(() => null)
  if (tree?.kind !== 'fs') setFsMode(false)
}

/**
 * Binds the mode to the open family tree (once per app run; the app relaunches
 * on every tree switch). Without a workspace API (web app, demo) the single
 * legacy flag stays in use.
 */
export function fsModeReady(): Promise<void> {
  binding ??= (async () => {
    try {
      const tree = await openTree()
      workspaceId = tree.id
      treeKind = tree.kind
    } catch {
      workspaceId = null
    } finally {
      bound = true
      window.dispatchEvent(new Event('fs-mode-changed'))
    }
  })()
  return binding
}
/**
 * Whether it is settled how the open tree begins. This, too, belongs to the TREE: as one
 * answer for the whole installation it kept every later empty tree from offering
 * FamilySearch at all.
 */
export function startChoiceSeen(): boolean {
  return localStorage.getItem(modeKey()) !== null
}

/** The open tree is about to be emptied: how it begins is asked again. */
export function clearStartChoice(): void {
  localStorage.removeItem(modeKey())
}

const FROM_FS_KEY = 'tm_start_from_fs'

/** The tree opened next is to be filled from FamilySearch, without asking. */
export function startNextTreeFromFs(): void {
  localStorage.setItem(FROM_FS_KEY, '1')
}

/** Whether the open tree was made to be filled from FamilySearch. Asked once. */
export function takeStartFromFs(): boolean {
  const wanted = localStorage.getItem(FROM_FS_KEY) !== null
  localStorage.removeItem(FROM_FS_KEY)
  return wanted
}

/**
 * The 1.8.17 "FamilySearch has arrived — create a NEW family tree to use it"
 * notice.
 */
export function fsArrivedNoticeSeen(): boolean {
  return localStorage.getItem('tm_fs_arrived_notice') === '1'
}
export function markFsArrivedNoticeSeen(): void {
  localStorage.setItem('tm_fs_arrived_notice', '1')
}
