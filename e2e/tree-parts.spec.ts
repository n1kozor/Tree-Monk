import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './helpers'

let app: ElectronApplication
let window: Page

test.beforeAll(async () => {
  ;({ app, window } = await launchApp())
  await window.evaluate(async () => {
    const add = (givenName: string, sex: 'M' | 'F') => window.api.people.create({ givenName, surname: 'Minta', sex })
    const [pal, eva, anna, bela, apos] = [
      await add('Pál', 'M'),
      await add('Éva', 'F'),
      await add('Anna', 'F'),
      await add('Béla', 'M'),
      await add('Após', 'M')
    ]
    await window.api.families.create({ husbandId: pal.id, wifeId: eva.id, childIds: [anna.id] })
    await window.api.families.create({ husbandId: bela.id, wifeId: anna.id, childIds: [] })
    await window.api.families.create({ husbandId: apos.id, wifeId: null, childIds: [bela.id] })
    await window.api.settings.setDefaultRoot(anna.id)
  })
  await window.reload()
  const splash = window.locator('.tm-splash')
  await splash.waitFor()
  await splash.waitFor({ state: 'detached' })
})

test.afterAll(async () => {
  await app?.close()
})

const people = (name: string) => window.getByRole('main').getByRole('button', { name: new RegExp(name) })
const menu = async (): Promise<void> => {
  // While the last one fades out it still catches the clicks.
  await window.getByRole('menu').waitFor({ state: 'detached' })
  await window.getByTestId('workspace-picker').click()
}

test('shows a part of the tree only, and the whole tree again', async () => {
  await window.getByTestId('nav-people').click()
  await expect(people('Após')).toHaveCount(1)

  await menu()
  await window.getByTestId('tree-part-new').click()
  await window.getByTestId('part-ancestors').click()
  await window.getByRole('dialog').getByRole('switch').click()
  await window.getByRole('dialog').locator('button[type=submit]').click()
  await expect(window.locator('[data-view="tree"]')).toBeVisible()
  await expect(window.getByTestId('workspace-picker')).toContainText('Anna')

  await window.getByTestId('nav-people').click()
  await expect(people('Pál')).toHaveCount(1)
  await expect(people('Após')).toHaveCount(0)
  await expect(people('Béla')).toHaveCount(0)

  // It stays open for the next time …
  await window.reload()
  await window.locator('.tm-splash').waitFor({ state: 'detached' })
  await expect(window.getByTestId('workspace-picker')).toContainText('Anna')
  // … until the whole tree is asked for.
  await menu()
  await expect(window.getByTestId('tree-part')).toHaveCount(2)
  await window.getByTestId('tree-part').first().click()
  await window.getByTestId('nav-people').click()
  await expect(people('Após')).toHaveCount(1)
})

test('removes a part, but none of its people', async () => {
  await menu()
  await window.getByTestId('tree-part').nth(1).click()
  await menu()
  await window.getByTestId('tree-part-remove').click()
  await menu()
  await expect(window.getByTestId('tree-part')).toHaveCount(0)
  await window.keyboard.press('Escape')
  expect(await window.evaluate(async () => (await window.api.people.list()).length)).toBe(5)
})
