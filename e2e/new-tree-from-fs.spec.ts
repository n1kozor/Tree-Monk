import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './helpers'

let app: ElectronApplication
let window: Page

test.beforeAll(async () => {
  ;({ app, window } = await launchApp())
  // This build may know FamilySearch or not; here it does, and nobody is signed in.
  await app.evaluate(({ ipcMain }) => {
    const answers: Record<string, () => unknown> = {
      'familysearch:configured': () => true,
      'familysearch:signedIn': () => false,
      // Every tree would invite to support the program once.
      'supportInvite:status': () => true
    }
    for (const [channel, answer] of Object.entries(answers)) {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, answer)
    }
  })
})

test.afterAll(async () => {
  await app?.close()
})

/** Through the splash of a tree that was just opened. */
const started = async (): Promise<void> => {
  const splash = window.locator('.tm-splash')
  await splash.waitFor()
  await splash.waitFor({ state: 'detached' })
}

const create = async (entry: 'workspace.create' | 'fs', name: string): Promise<void> => {
  await window.getByTestId('workspace-picker').click()
  if (entry === 'fs') await window.getByTestId('workspace-create-fs').click()
  else await window.getByTestId('workspace-create').click()
  await window.getByRole('dialog').getByRole('textbox').first().fill(name)
  await window.getByRole('dialog').getByRole('textbox').first().press('Enter')
  await started()
}

test('asks in every new tree how it begins, not only in the first one', async () => {
  await create('workspace.create', 'Második')
  await window.getByTestId('start-manual').click()
  await window.getByTestId('start-confirm').click()
  await expect(window.getByRole('dialog')).toHaveCount(0)
  // Answered: this tree does not ask again …
  await window.reload()
  await started()
  await expect(window.getByTestId('start-manual')).toHaveCount(0)
  // … but as long as it is empty it can still be filled from FamilySearch.
  await window.getByTestId('nav-tree').click()
  await window.getByTestId('tree-from-fs').click()
  await expect(window.getByRole('dialog')).toBeVisible()
  await window.keyboard.press('Escape')
  await expect(window.getByRole('dialog')).toHaveCount(0)

  await create('workspace.create', 'Harmadik')
  await expect(window.getByTestId('start-fs')).toBeVisible()
  await window.getByTestId('start-manual').click()
  await window.getByTestId('start-confirm').click()
})

test('makes a tree from FamilySearch straight from the tree picker', async () => {
  await create('fs', 'FamilySearch-fa')
  const dialog = window.getByRole('dialog')
  await expect(dialog).toBeVisible()
  // Where to sign in, without the question of how to begin.
  await expect(window.getByTestId('start-fs')).toHaveCount(0)
  await expect(dialog.getByRole('button')).toHaveCount(2)
})
