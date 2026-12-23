import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './helpers'

let app: ElectronApplication
let window: Page

test.beforeAll(async () => {
  ;({ app, window } = await launchApp())
})

test.afterAll(async () => {
  await app?.close()
})

test('collapses and re-expands the sidebar', async () => {
  const sidebar = window.getByTestId('sidebar')
  const expandedWidth = (await sidebar.boundingBox())!.width

  await window.getByTestId('toggle-sidebar').click()
  // The width animates down to the collapsed rail.
  await expect.poll(async () => (await sidebar.boundingBox())?.width ?? expandedWidth).toBeLessThan(
    expandedWidth
  )
  const collapsedWidth = (await sidebar.boundingBox())!.width

  await window.getByTestId('toggle-sidebar').click()
  await expect.poll(async () => (await sidebar.boundingBox())?.width ?? collapsedWidth).toBeGreaterThan(
    collapsedWidth
  )
})

test('shows every entry of the menu, however low the window and large the type', async () => {
  const cut = (): Promise<(string | null)[]> =>
    window.getByTestId('sidebar').evaluate((sidebar) => {
      const end = (el: Element): number => el.getBoundingClientRect().bottom
      const nav = sidebar.querySelector('nav')!
      const isCut = (el: Element): boolean => end(el) > (nav.contains(el) ? end(nav) : innerHeight)
      return [...sidebar.querySelectorAll('button')].filter(isCut).map((el) => el.getAttribute('data-testid'))
    })

  for (const [width, height] of [[1440, 900], [1024, 680]]) {
    await app.evaluate(
      ({ BrowserWindow }, [width, height]) => BrowserWindow.getAllWindows().find((win) => win.isVisible())!.setSize(width, height),
      [width, height]
    )
    await expect.poll(() => window.evaluate(() => outerHeight)).toBe(height)
    for (const size of [/^(Small|Kicsi)$/, /^(Medium|Közepes)$/, /^(Large|Nagy)$/]) {
      await window.getByTestId('nav-accessibility-flyout').click()
      await window.getByRole('radio', { name: size }).click()
      await window.keyboard.press('Escape')
      for (const state of ['open', 'folded']) {
        expect(await cut(), `${height}, ${size}, ${state}`).toEqual([])
        await window.getByTestId('toggle-sidebar').click()
      }
    }
  }
})
