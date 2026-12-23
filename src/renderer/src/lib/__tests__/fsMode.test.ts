import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Ws = { id: string; kind?: 'fs' | 'manual' }

/** Fresh module per test: the binding is once per app run (the app relaunches
 *  on every family-tree switch), so each test is one "run" with one open tree. */
async function openTree(active: Ws, list: Ws[] = [active]): Promise<typeof import('@/lib/fsMode')> {
  vi.resetModules()
  ;(window as unknown as { api: unknown }).api = {
    workspaces: { list: async () => list, active: async () => active }
  }
  const mod = await import('@/lib/fsMode')
  await mod.fsModeReady()
  return mod
}

describe('FamilySearch mode is per family tree', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    delete (window as unknown as { api?: unknown }).api
  })

  it('a tree imported from FamilySearch is in FamilySearch mode', async () => {
    expect((await openTree({ id: 'A', kind: 'fs' })).isFsMode()).toBe(true)
  })

  it('a local GEDCOM tree does not inherit the mode of a FamilySearch tree', async () => {
    const fsTree = await openTree({ id: 'A', kind: 'fs' })
    expect(fsTree.isFsMode()).toBe(true)
    const local = await openTree({ id: 'B', kind: 'manual' })
    expect(local.isFsMode()).toBe(false)
  })

  it('ignores the old installation-wide flag and the earlier per-tree values', async () => {
    localStorage.setItem('tm_fs_mode', '1')
    // Written by the first per-tree attempt from FamilySearch ids in a GEDCOM file.
    localStorage.setItem('tm_fs_mode:GOZ', '1')
    expect((await openTree({ id: 'GOZ', kind: 'manual' })).isFsMode()).toBe(false)
    expect((await openTree({ id: 'NEW' })).isFsMode()).toBe(false)
  })

  it('the user’s own choice for a tree wins, both ways, across restarts', async () => {
    const b = await openTree({ id: 'B', kind: 'manual' })
    b.setFsMode(true) // signed in from this tree on purpose
    expect((await openTree({ id: 'A', kind: 'manual' })).isFsMode()).toBe(false)
    expect((await openTree({ id: 'B', kind: 'manual' })).isFsMode()).toBe(true)

    const a = await openTree({ id: 'C', kind: 'fs' })
    a.setFsMode(false) // "switch to manual" chosen for this tree
    expect((await openTree({ id: 'C', kind: 'fs' })).isFsMode()).toBe(false)
  })

  it('signing out makes a local tree a local one again, but not one from FamilySearch', async () => {
    const local = await openTree({ id: 'B', kind: 'manual' })
    local.setFsMode(true)
    await local.leaveFsMode()
    expect(local.isFsMode()).toBe(false)

    const imported = await openTree({ id: 'C', kind: 'fs' })
    imported.setFsMode(true)
    await imported.leaveFsMode()
    expect(imported.isFsMode()).toBe(true)
  })

  it('an empty tree follows the start chooser', async () => {
    const fresh = await openTree({ id: 'NEW' })
    fresh.setFsMode(true)
    expect((await openTree({ id: 'NEW', kind: 'manual' })).isFsMode()).toBe(true)
  })

  it('takes the kind from the (backfilled) workspace list', async () => {
    expect((await openTree({ id: 'A' }, [{ id: 'A', kind: 'fs' }])).isFsMode()).toBe(true)
  })

  it('answers false until the tree is known', async () => {
    vi.resetModules()
    localStorage.setItem('tm_fs_mode', '1')
    const mod = await import('@/lib/fsMode')
    expect(mod.isFsMode()).toBe(false)
  })

  it('without a workspace API the single legacy flag still works', async () => {
    vi.resetModules()
    localStorage.setItem('tm_fs_mode', '1')
    const mod = await import('@/lib/fsMode')
    await mod.fsModeReady()
    expect(mod.isFsMode()).toBe(true)
  })
})
