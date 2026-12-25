import { test, expect } from '@playwright/test'
import { launchApp } from './helpers'

test('a skipped group of places stays quiet until one of them is used again', async () => {
  const { app, window } = await launchApp()
  try {
    const add = (givenName: string, birthPlace: string): Promise<unknown> =>
      window.evaluate((person) => window.api.people.create({ surname: 'Minta', ...person }), { givenName, birthPlace })
    const waiting = (): Promise<number> => window.evaluate(async () => (await window.api.values.summary('hu')).place)
    const open = async (): Promise<void> => {
      await window.reload()
      await window.locator('.tm-splash').waitFor({ state: 'detached' })
      await window.getByTestId('nav-issues').click()
      await window.locator('[role=tab][id$="-trigger-cleanup"]').click()
      await window.getByTestId('cleanup-kind-place').click()
    }
    await add('Pál', 'Csány, Heves')
    await add('Éva', 'csány, heves')
    await open()
    await window.getByTestId('cleanup-skip').click()
    await expect(window.getByTestId('cleanup-ask-again')).toBeVisible()
    expect(await waiting()).toBe(0)

    // The page was closed since: it still is skipped, and can be looked at again.
    await open()
    await expect(window.getByTestId('cleanup-skip')).toHaveCount(0)
    await window.getByTestId('cleanup-ask-again').click()
    await expect(window.getByTestId('cleanup-skip')).toBeVisible()
    await window.getByTestId('cleanup-skip').click()
    await expect.poll(waiting).toBe(0)

    // Another ancestor from there brings the question back.
    await add('Anna', 'csány, heves')
    expect(await waiting()).toBe(1)
    await open()
    await expect(window.getByTestId('cleanup-skip')).toBeVisible()
  } finally {
    await app.close()
  }
})
