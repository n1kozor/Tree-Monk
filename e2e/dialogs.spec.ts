import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp, openedOutside } from './helpers'

// The support and help windows open and close cleanly; feedback goes to the mail program.
let app: ElectronApplication
let window: Page

test.beforeAll(async () => {
  ;({ app, window } = await launchApp())
})

test.afterAll(async () => {
  await app?.close()
})

const DIALOGS = [
  { name: 'support', testid: 'open-support' },
  { name: 'help', testid: 'open-help' }
]

for (const d of DIALOGS) {
  test(`opens and closes the ${d.name} dialog`, async () => {
    await window.getByTestId(d.testid).click()
    await expect(window.getByRole('dialog')).toBeVisible()
    // Radix dialogs close on Escape and unmount their content from the DOM.
    await window.keyboard.press('Escape')
    await expect(window.getByRole('dialog')).toHaveCount(0)
  })
}

test('a dialog fades in and out where it stands', async () => {
  // Where its middle is and how much of it can be seen, picture by picture, until it is gone.
  const pictures = window.evaluate(
    () =>
      new Promise<{ x: number; y: number; opacity: number }[]>((done) => {
        const seen: { x: number; y: number; opacity: number }[] = []
        const look = (): void => {
          const dialog = document.querySelector('[role=dialog]')
          if (!dialog && seen.length) return done(seen)
          if (dialog) {
            const { x, y, width, height } = dialog.getBoundingClientRect()
            seen.push({ x: x + width / 2, y: y + height / 2, opacity: Number(getComputedStyle(dialog).opacity) })
          }
          requestAnimationFrame(look)
        }
        look()
      })
  )
  await window.getByTestId('open-help').click()
  await expect(window.getByRole('dialog')).toHaveCSS('opacity', '1')
  await window.keyboard.press('Escape')

  const seen = await pictures
  for (const axis of ['x', 'y'] as const) {
    const places = seen.map((picture) => picture[axis])
    expect(Math.max(...places) - Math.min(...places)).toBeLessThan(2)
  }
  // One that vanishes at once was last seen in full.
  expect(seen.at(-1)!.opacity).toBeLessThan(1)
})

test('reporting a bug writes to the developer', async () => {
  await window.getByTestId('open-feedback').click()
  await expect.poll(() => openedOutside(app)).toMatch(/^mailto:.+@.+/)
})

test('a message can be read and used while a dialog is open', async () => {
  await window.getByTestId('nav-people').click()
  await window.getByTestId('people-add').first().click()
  const panel = window.getByTestId('person-panel')
  await panel.getByRole('button', { name: /^(More actions|További műveletek)$/i }).click()
  await window.getByRole('menuitem', { name: /^(Delete|Törlés)$/ }).click()
  await window.getByTestId('confirm-ok').click()
  await expect(panel).toHaveCount(0)

  await window.getByTestId('open-help').click()
  const help = window.getByRole('dialog')
  await expect(help).toBeVisible()
  // The click only arrives if nothing lies over the message.
  await window.locator('[data-sonner-toast] [data-button]').click()
  await expect
    .poll(() =>
      window.evaluate(async () => {
        const { api } = globalThis as unknown as { api: { people: { list(): Promise<unknown[]> } } }
        return (await api.people.list()).length
      })
    )
    .toBe(1)
  // What was open stays open.
  await expect(help).toBeVisible()
  await window.keyboard.press('Escape')
  await expect(help).toHaveCount(0)
})
