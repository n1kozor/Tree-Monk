import { expect, test } from '@playwright/test'
import { launchApp, openedOutside } from './helpers'

test('introduces the paid edition and opens its page in the language of the app', async () => {
  const { app, window } = await launchApp()
  // An empty tree would ask how to begin after every reload.
  await window.evaluate(() => window.api.people.create({ givenName: 'Anna', surname: 'Próba' }))
  const offer = window.getByTestId('pro-offer')
  const dialog = window.getByRole('dialog', { name: 'TreeMonk 2027 Pro' })

  // Its page exists in three languages; everybody else gets the English one.
  for (const [language, page] of [['hu', 'hu'], ['de', 'de'], ['fr', 'en']]) {
    await window.evaluate((lang) => localStorage.setItem('treemonk.lang', lang), language)
    await window.reload()
    const splash = window.locator('.tm-splash')
    await splash.waitFor()
    await splash.waitFor({ state: 'detached' })
    await offer.click()
    await expect(dialog.getByRole('listitem')).toHaveCount(5)
    await dialog.getByRole('button').nth(1).click()
    await expect.poll(() => openedOutside(app)).toBe(`https://treemonk.eu/${page}/pro`)
    await dialog.getByRole('button').first().click()
    await expect(dialog).toBeHidden()
  }

  // The button keeps its place in the smallest window, and the top bar does not overflow.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.isVisible())!.setContentSize(1024, 680))
  await expect(offer).toBeInViewport({ ratio: 1 })
  expect(await window.locator('header').first().evaluate((bar) => bar.scrollWidth - bar.clientWidth)).toBe(0)
  await app.close()
})
