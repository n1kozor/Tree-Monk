import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './helpers'

// Every part of the settings opens, and what is changed there takes effect at once.

let app: ElectronApplication
let window: Page

test.beforeAll(async () => {
  ;({ app, window } = await launchApp())
  await window.getByTestId('nav-settings').click()
})

test.afterAll(async () => {
  await app?.close()
})

for (const part of ['appearance', 'data', 'io', 'audio', 'api', 'news', 'help', 'danger']) {
  test(`shows the part "${part}"`, async () => {
    await window.getByTestId(`settings-${part}`).click()
    await expect(window.getByTestId(`settings-${part}`)).toHaveAttribute('aria-current', 'page')
    await expect(window.locator('[data-view="settings"] .tm-card').first()).toBeVisible()
  })
}

test('the local API starts, moves to another port, and stops', async () => {
  const [first, second] = [47831, 47832]
  const answers = (port: number): Promise<boolean> =>
    fetch(`http://127.0.0.1:${port}/api/v1/ping`).then(
      (res) => res.ok,
      () => false
    )
  await window.evaluate((port) => window.api.apiServer.setConfig({ port }), first)
  await window.getByTestId('settings-help').click()
  await window.getByTestId('settings-api').click()

  const enabled = window.getByRole('main').getByRole('switch').first()
  await expect(enabled).not.toBeChecked()
  expect(await answers(first)).toBe(false)
  await enabled.click()
  await expect.poll(() => answers(first)).toBe(true)

  const port = window.getByRole('main').locator('input[inputmode="numeric"]')
  await port.fill('80')
  await port.press('Enter')
  await expect(port, 'a reserved port is not taken').toHaveValue(String(first))
  await port.fill(String(second))
  await port.press('Enter')
  await expect.poll(() => answers(second)).toBe(true)
  expect(await answers(first)).toBe(false)

  await enabled.click()
  await expect.poll(() => answers(second)).toBe(false)
})
