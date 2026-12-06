import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './helpers'

let app: ElectronApplication
let window: Page
let rootId: string

test.beforeAll(async () => {
  ;({ app, window } = await launchApp())
  expect(await app.evaluate(({ app }) => app.getPath('userData'))).toContain('treemonk-e2e-')
  rootId = await window.evaluate(async () => {
    localStorage.setItem('tm_fs_arrived_notice', '1')
    await window.api.supportInvite.markSeen()
    const root = await window.api.people.create({ givenName: 'RequestRoot', surname: 'Regression', sex: 'M' })
    const child = await window.api.people.create({ givenName: 'DelayedChild', surname: 'Regression', sex: 'M' })
    const grandchild = await window.api.people.create({ givenName: 'DelayedGrandchild', surname: 'Regression', sex: 'F' })
    await window.api.families.create({ husbandId: root.id, childIds: [child.id] })
    await window.api.families.create({ husbandId: child.id, childIds: [grandchild.id] })
    await window.api.settings.setDefaultRoot(root.id)
    return root.id
  })
  await window.reload()
  await window.getByTestId('nav-tree').click()
  await window.getByTitle('Álló', { exact: true }).click()
  await expect(window.getByTitle('Mind kinyit', { exact: true })).toBeVisible()
})

test.afterAll(async () => { await app?.close() })

test('collapse all ignores an in-flight expand-all response and later expansion still works', async ({}, info) => {
  const child = window.getByText('Regression DelayedChild', { exact: true })
  const grandchild = window.getByText('Regression DelayedGrandchild', { exact: true })
  await expect(child).toHaveCount(0)
  await expect(grandchild).toHaveCount(0)

  // Hold the real response in the temporary Electron instance. The database,
  // renderer and all subsequent requests still exercise their normal paths.
  await app.evaluate(({ ipcMain }) => {
    type Handler = (...args: unknown[]) => unknown
    type DelayState = { started: boolean; finished: boolean; release?: () => void }
    const state = globalThis as typeof globalThis & { portraitDelay?: DelayState }
    const handlers = (ipcMain as typeof ipcMain & { _invokeHandlers: Map<string, Handler> })._invokeHandlers
    const channel = 'tree:personDescendants'
    const original = handlers.get(channel)
    if (!original) throw new Error('Missing personDescendants IPC handler')
    const pending: DelayState = { started: false, finished: false }
    state.portraitDelay = pending
    let holdFirst = true
    ipcMain.removeHandler(channel)
    ipcMain.handle(channel, async (...args) => {
      const result = await original(...args)
      if (holdFirst) {
        holdFirst = false
        pending.started = true
        await new Promise<void>(resolve => { pending.release = resolve })
        pending.finished = true
      }
      return result
    })
  })

  await window.getByTitle('Mind kinyit', { exact: true }).click()
  await expect.poll(() => app.evaluate(() => (globalThis as typeof globalThis & { portraitDelay?: { started: boolean } }).portraitDelay?.started)).toBe(true)
  await window.getByTitle('Mind becsuk', { exact: true }).click()
  await app.evaluate(() => (globalThis as typeof globalThis & { portraitDelay?: { release?: () => void } }).portraitDelay?.release?.())
  await expect.poll(() => app.evaluate(() => (globalThis as typeof globalThis & { portraitDelay?: { finished: boolean } }).portraitDelay?.finished)).toBe(true)

  // Round-trip through the same IPC channel, then wait for React to paint the
  // delayed response. This also proves the fixture actually has descendants.
  const descendants = await window.evaluate(id => window.api.tree.personDescendants(id), rootId)
  expect(descendants?.descendants.length).toBeGreaterThan(0)
  await window.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await expect(child).toHaveCount(0)
  await expect(grandchild).toHaveCount(0)
  await window.screenshot({ path: info.outputPath('collapsed-after-late-response.png') })

  await window.getByTitle('Mind kinyit', { exact: true }).click()
  await expect(child).toBeVisible()
  await expect(grandchild).toBeVisible()
  await window.screenshot({ path: info.outputPath('expanded-after-cancellation.png') })
})
