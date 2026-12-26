import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './helpers'
import { readFileSync } from 'fs'
const hu = JSON.parse(readFileSync('src/renderer/src/i18n/locales/hu.json', 'utf8'))

/** A FamilySearch that only exists here, and says the same of everybody. */
async function start(app: ElectronApplication, window: Page, answer: object): Promise<void> {
  expect(await app.evaluate(({ app }) => app.getPath('userData'))).toContain('treemonk-e2e-')
  await app.evaluate(({ ipcMain }, preview) => {
    const handlers: Record<string, () => unknown> = {
      'familysearch:configured': () => true,
      'familysearch:signedIn': () => true,
      'familysearch:syncPreview': () => preview
    }
    for (const [channel, handler] of Object.entries(handlers)) {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, handler)
    }
  }, answer)
  await window.evaluate(async () => {
    const tree = await window.api.workspaces.active()
    localStorage.setItem(`tm_tree_fs_mode:${tree.id}`, '1')
    localStorage.setItem('tm_fs_arrived_notice', '1')
    localStorage.setItem('treemonk.lang', 'hu')
    await window.api.supportInvite.markSeen()
    const husband = await window.api.people.create({ givenName: 'Pál', surname: 'Minta', fsId: 'AAAA-BBB', sex: 'M' })
    const wife = await window.api.people.create({ givenName: 'Éva', surname: 'Kézi', sex: 'F' })
    await window.api.families.create({ husbandId: husband.id, wifeId: wife.id })
  })
  await window.reload()
  await window.getByTestId('nav-tree').click()
  await window.getByRole('button', { name: hu.fsScan.button, exact: true }).click()
}
const content = Object.fromEntries(
  ['notes', 'sources', 'media', 'occupations', 'events'].map((key) => [key, { local: 1, remote: 1 }])
)

test('the search for changes says whom it left out, and shows them', async () => {
  const { app, window } = await launchApp()
  try {
    await start(app, window, { fields: [], newRelatives: [], content, removed: [], isFirstLook: true })
    const dialog = window.getByTestId('fs-scan-dialog')
    await expect(dialog).toContainText(hu.fsScan.allUpToDate)
    await expect(dialog.getByTestId('fs-scan-first-look')).toContainText('1 személy')
    await dialog.getByTestId('fs-scan-unlinked').getByRole('button').click()
    const main = window.getByRole('main')
    await expect(main.getByText(hu.query.fields.fsId, { exact: true })).toBeVisible()
    // The tree stays mounted behind it.
    await expect(main.getByText(/Kézi Éva/).filter({ visible: true }).first()).toBeVisible()
    await expect(main.getByText(/Minta Pál/).filter({ visible: true })).toHaveCount(0)
    if (process.env.SHOTS) await window.screenshot({ path: `${process.env.SHOTS}/query.png` })
  } finally {
    await app.close()
  }
})
