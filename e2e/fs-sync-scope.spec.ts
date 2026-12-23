import { test, expect } from '@playwright/test'
import { launchApp } from './helpers'
import { readFileSync } from 'fs'
const hu = JSON.parse(readFileSync('src/renderer/src/i18n/locales/hu.json', 'utf8'))

test('FS refresh defaults to content only and expansion requires an explicit checkbox', async () => {
  const { app, window } = await launchApp()
  try {
    expect(await app.evaluate(({ app }) => app.getPath('userData'))).toContain('treemonk-e2e-')
    await app.evaluate(({ ipcMain }) => {
      const state = globalThis as typeof globalThis & { syncArgs?: unknown[] }
      const handlers: Record<string, (...args: any[]) => unknown> = {
        'familysearch:configured': () => true,
        'familysearch:signedIn': () => true,
        'familysearch:syncPreview': () => ({ fields: [], newRelatives: [{ fid: 'ABCD-123', name: 'New Relative', kind: 'parent' }], content: Object.fromEntries(['notes', 'sources', 'media', 'occupations', 'events'].map(key => [key, { local: 1, remote: 1 }])) }),
        'familysearch:syncPerson': (_, ...args) => { state.syncArgs = args; return { found: true, updated: 1, addedRelatives: [] } }
      }
      for (const [channel, handler] of Object.entries(handlers)) { ipcMain.removeHandler(channel); ipcMain.handle(channel, handler) }
    })
    await window.evaluate(async () => {
      const tree = await window.api.workspaces.active()
      localStorage.setItem(`tm_tree_fs_mode:${tree.id}`, '1')
      localStorage.setItem('tm_fs_arrived_notice', '1')
      localStorage.setItem('treemonk.lang', 'hu')
      await window.api.supportInvite.markSeen()
      await window.api.people.create({ givenName: 'ScopeTest', surname: 'Person', fsId: 'AAAA-BBB', sex: 'M' })
    })
    await window.reload()
    await window.getByTestId('nav-people').click()
    const pull = async (): Promise<void> => {
      await window.getByTestId('person-fs-menu').click()
      await window.getByRole('menuitem', { name: hu.fs.pullBtn, exact: true }).click()
    }
    await window.getByRole('main').getByRole('button', { name: /^Person ScopeTest/ }).click()
    await window.getByRole('button', { name: new RegExp(hu.person.openProfile) }).click()
    await pull()
    const box = window.getByTestId('fs-sync-include-relatives')
    await expect(box).not.toBeChecked()
    await expect(window.getByText('New Relative', { exact: true })).toHaveCount(0)
    // Same-count source edits remain refreshable even if the preview has no field differences.
    await window.getByRole('button', { name: hu.fs.applyPull, exact: true }).click()
    expect(await app.evaluate(() => (globalThis as any).syncArgs)).toMatchObject(['AAAA-BBB', { includeRelatives: false }])
    await pull()
    await box.check()
    await expect(window.getByText('New Relative', { exact: true })).toBeVisible()
    await window.getByRole('button', { name: hu.fs.applyPull, exact: true }).click()
    expect(await app.evaluate(() => (globalThis as any).syncArgs)).toMatchObject(['AAAA-BBB', { includeRelatives: true }])
    await pull()
    await expect(box).not.toBeChecked()
  } finally { await app.close() }
})
