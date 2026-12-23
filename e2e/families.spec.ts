import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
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
