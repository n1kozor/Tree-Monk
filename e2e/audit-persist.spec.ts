import { test, expect, type Page } from '@playwright/test'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { launchApp } from './helpers'

type Audit = { audit: { query(filter: object): Promise<{ total: number }> } }
const entries = (page: Page): Promise<number> =>
  page.evaluate(async () => (await (globalThis as unknown as { api: Audit }).api.audit.query({})).total)

// Proves the change history is NOT lost on restart: it lives in the same SQLite
// file as the data, so a second launch against the same userData dir still sees
// the entries recorded in the first.
test('the audit log survives an app restart', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'treemonk-persist-'))

  // --- First launch: make a change, read the history count. ---
  let { app, window } = await launchApp({ dataDir })
  await window.getByTestId('nav-people').click()
  await window.getByTestId('people-add').first().click()
  await expect(window.getByTestId('person-panel')).toBeVisible()
  const first = await entries(window)
  expect(first).toBeGreaterThan(0)
  await app.close()

  // --- Second launch, SAME data dir: the history is still there. ---
  ;({ app, window } = await launchApp({ dataDir }))
  expect(await entries(window)).toBeGreaterThanOrEqual(first)
  await app.close()
  rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
})
