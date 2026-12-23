import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { launchApp } from './helpers'

let app: ElectronApplication
let window: Page

test.beforeAll(async () => {
  ;({ app, window } = await launchApp())
  await window.evaluate(async () => {
    const father = await window.api.people.create({ surname: 'Tóth', givenName: 'Péter', sex: 'M' })
    const mother = await window.api.people.create({ surname: 'Kiss', givenName: 'Anna', sex: 'F' })
    await window.api.families.create({ husbandId: father.id, wifeId: mother.id })
  })
  await window.reload()
  await window.getByTestId('nav-families').click()
})

test.afterAll(async () => {
  await app?.close()
})

test('Escape closes what was opened last: the person, then the family', async () => {
  const family = window.getByTestId('family-detail')
  const person = window.getByTestId('person-panel')
  await window.getByTestId('family-card').first().click()
  await expect(family).toBeVisible()
  await family.getByRole('button', { name: /Tóth/ }).first().click()
  await expect(person).toBeVisible()

  await window.keyboard.press('Escape')
  await expect(person).toHaveCount(0)
  await expect(family).toBeVisible()
  await window.keyboard.press('Escape')
  await expect(family).toHaveCount(0)
})

test.describe('a marriage with a nameless partner', () => {
  const marriages = (): Promise<number> => window.evaluate(async () => (await window.api.families.list()).length)
  /** Chooses the last entry of the menu in the row: to delete it. */
  const remove = async (row: Locator): Promise<void> => {
    await row.getByRole('button').last().click()
    await window.getByRole('menuitem').last().press('Enter')
  }

  test.beforeAll(async () => {
    await window.evaluate(async () => {
      const he = await window.api.people.create({ surname: 'Szabó', givenName: 'Ádám', sex: 'M' })
      const child = await window.api.people.create({ surname: 'Szabó', givenName: 'Éva', sex: 'F' })
      await window.api.families.create({ husbandId: he.id, marriageDate: '1960' })
      await window.api.families.create({ husbandId: he.id, childIds: [child.id] })
    })
    await window.reload()
    await window.getByTestId('nav-people').click()
    await window.locator('text=Szabó Ádám >> visible=true').first().click()
    await window.getByTestId('person-panel').getByRole('tab').nth(1).click()
  })

  test('can be deleted, and brought back', async () => {
    await expect(window.getByTestId('nameless-partner')).toHaveCount(2)
    const before = await marriages()
    await remove(window.getByTestId('nameless-partner').first())
    await expect(window.getByTestId('nameless-partner')).toHaveCount(1)
    expect(await marriages()).toBe(before - 1)

    await window.locator('[data-sonner-toast] button[data-action]').first().press('Enter')
    await expect(window.getByTestId('nameless-partner')).toHaveCount(2)
    expect(await marriages()).toBe(before)
  })

  test('asks first when children belong to it', async () => {
    const before = await marriages()
    await remove(window.getByTestId('nameless-partner').last())
    await expect(window.getByRole('dialog')).toContainText('Szabó Ádám')
    expect(await marriages()).toBe(before)
    await window.getByTestId('confirm-ok').click()
    await expect(window.getByTestId('nameless-partner')).toHaveCount(1)
    expect(await marriages()).toBe(before - 1)
    expect(await window.evaluate(async () => (await window.api.people.list()).some((p) => p.givenName === 'Éva'))).toBe(true)
  })
})
