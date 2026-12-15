/**
 * FamilySearch mode: chosen at first launch (or by signing in later). Gates
 * the FS sync buttons, the session prompt and the background change-watcher.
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

/**
 * Binds the mode to the open family tree (once per app run; the app relaunches
 * on every tree switch). Without a workspace API (web app, demo) the single
 * legacy flag stays in use.
 */
export function fsModeReady(): Promise<void> {
  binding ??= (async () => {
    try {
      const [list, active] = await Promise.all([window.api.workspaces.list(), window.api.workspaces.active()])
      const ws = list.find((w) => w.id === active.id) ?? active
      workspaceId = ws.id
      treeKind = ws.kind
    } catch {
      workspaceId = null
    } finally {
      bound = true
      window.dispatchEvent(new Event('fs-mode-changed'))
    }
  })()
  return binding
}
export function startChoiceSeen(): boolean {
  return localStorage.getItem('tm_start_choice') === '1'
}
export function markStartChoiceSeen(): void {
  localStorage.setItem('tm_start_choice', '1')
}

/** Clear the start choice so the FS/Manual picker shows again (used by wipe
 *  and new-family-tree, which both start an empty database). */
export function clearStartChoice(): void {
  localStorage.removeItem('tm_start_choice')
}
export function reimportNoticeSeen(): boolean {
  return localStorage.getItem('tm_fs_reimport_notice') === '1'
}
export function markReimportNoticeSeen(): void {
  localStorage.setItem('tm_fs_reimport_notice', '1')
}

/**
 * The 1.8.17 "FamilySearch has arrived — create a NEW family tree to use it"
 * notice. Deliberately a SEPARATE flag from the old reimport notice: that one
 * was already marked seen for many users (and for everyone the app defaulted to
 * Manual), which would have silently swallowed this message for exactly the
 * people it is meant for.
 */
export function fsArrivedNoticeSeen(): boolean {
  return localStorage.getItem('tm_fs_arrived_notice') === '1'
}
export function markFsArrivedNoticeSeen(): void {
  localStorage.setItem('tm_fs_arrived_notice', '1')
}
