import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

interface Launch {
  /** A data folder prepared by the test; without one the app gets a new, empty one. */
  dataDir?: string
  env?: Record<string, string>
}

/**
 * Launches the REAL built TreeMonk app against a throwaway userData directory.
 * TreeMonk keeps its database under app.getPath('userData'), and Electron's
 * --user-data-dir switch redirects that — so every test run starts from a fresh,
 * empty database and NEVER touches the user's real genealogy data.
 */
export async function launchApp({ dataDir, env }: Launch = {}): Promise<{ app: ElectronApplication; window: Page }> {
  const dir = dataDir ?? mkdtempSync(join(tmpdir(), 'treemonk-e2e-'))
  const app = await electron.launch({
    args: ['out/main/index.js', `--user-data-dir=${dir}`],
    env: { ...(process.env as Record<string, string>), ...env }
  })
  if (!dataDir) app.on('close', () => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))
  // Nothing a test clicks may open the mail program or the browser of this machine.
  await app.evaluate(({ shell }) => {
    shell.openExternal = async (url) => void ((globalThis as { opened?: string }).opened = url)
  })
  const window = await app.firstWindow()
  // Out of the way of whoever works at this machine meanwhile. (Hidden, it would
  // draw one picture a second.)
  await app.evaluate(({ BrowserWindow }) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.setBackgroundThrottling(false)
      win.setPosition(-10000, 0)
    }
  })
  await window.waitForLoadState('domcontentloaded')
  await passGreetings(window)
  return { app, window }
}

/** What the page's own `window.api` is asked for here. */
type Api = {
  people: { list(): Promise<unknown[]> }
  familysearch: { configured(): Promise<boolean> }
  supportInvite: { markSeen(): Promise<void> }
}

/**
 * A new installation greets its user: a tree grows, two notices follow, and where the
 * build knows FamilySearch it asks how to begin. The tests start after all that.
 */
async function passGreetings(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(async () => {
    localStorage.setItem('tm_fs_arrived_notice', '1')
    await (globalThis as unknown as { api: Api }).api.supportInvite.markSeen()
  })
  await page.reload()
  const splash = page.locator('.tm-splash')
  await splash.waitFor()
  await splash.waitFor({ state: 'detached' })
  const asks = await page.evaluate(async () => {
    const { people, familysearch } = (globalThis as unknown as { api: Api }).api
    return (await familysearch.configured()) && (await people.list()).length === 0
  })
  if (!asks) return
  await page.getByTestId('start-manual').click()
  await page.getByTestId('start-confirm').click()
  await page.getByRole('dialog').waitFor({ state: 'detached' })
}

/** The last address the app wanted to open outside itself. */
export const openedOutside = (app: ElectronApplication): Promise<string | undefined> =>
  app.evaluate(() => (globalThis as { opened?: string }).opened)

const ENTRY = '[role=menuitemradio]'

/** Choose an entry of one of the app's selects. */
export async function pick(window: Page, testId: string, value: string): Promise<void> {
  await window.getByTestId(testId).click()
  await window.locator(`${ENTRY}[data-value="${value}"]`).click()
  // While it fades out it still catches the clicks.
  await window.getByRole('menu').waitFor({ state: 'detached' })
}

/** The values a select offers. */
export async function valuesOf(window: Page, testId: string): Promise<string[]> {
  await window.getByTestId(testId).click()
  const menu = window.getByRole('menu')
  await menu.locator(ENTRY).first().waitFor()
  const values = await menu
    .locator(ENTRY)
    .evaluateAll((entries) => entries.map((entry) => entry.getAttribute('data-value') ?? ''))
  await menu.press('Escape')
  await menu.waitFor({ state: 'detached' })
  return values
}

/** Every sidebar view: each has to open in an empty tree, too. */
export const VIEWS = [
  'dashboard',
  'tree',
  'people',
  'families',
  'documents',
  'templates',
  'map',
  'calendar',
  'issues',
  'query',
  'kinship',
  'collapse',
  'board',
  'research',
  'todos',
  'audit',
  'settings'
] as const
