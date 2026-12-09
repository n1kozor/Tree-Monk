import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { writeFileSync } from 'fs'
import { launchApp } from './helpers'

let app: ElectronApplication
let window: Page
// Deliberate gaps in all four grandparent branches, including single-parent
// families and two eighth-generation ancestors: this is not a complete tree.
const known = [
  ...Array.from({ length: 15 }, (_, i) => i + 1),
  16, 17, 20, 21, 24, 25, 28, 29,
  32, 33, 40, 41, 48, 49, 56, 57,
  64, 128, 112, 225
].sort((a, b) => a - b)

test.beforeAll(async () => {
  ;({ app, window } = await launchApp())
  expect(await app.evaluate(({ app }) => app.getPath('userData'))).toContain('treemonk-e2e-')
  await app.evaluate(({ BrowserWindow }) => {
    for (const window of BrowserWindow.getAllWindows()) {
      // The window remains hidden, but its startup transition must receive
      // animation frames before Playwright can click stable controls.
      window.webContents.setBackgroundThrottling(false)
      window.hide()
    }
  })
  await window.evaluate(async numbers => {
    localStorage.setItem('tm_fs_arrived_notice', '1')
    localStorage.setItem('treemonk.lang', 'hu')
    await window.api.supportInvite.markSeen()
    const ids: Record<number, string> = {}
    for (const n of numbers) {
      const person = await window.api.people.create({
        surname: n === 128 ? 'Щербакова-Ёлкина' : n === 225 ? 'Schönberg-Lichtenstein' : 'Tölgyesi',
        givenName: n === 128 ? 'Екатерина' : n === 225 ? 'Friedrich-Wilhelm' : `Ős-${String(n).padStart(3, '0')}`,
        birthDate: String(2000 - Math.floor(Math.log2(n)) * 30)
      })
      ids[n] = person.id
    }
    for (const n of numbers) {
      if (ids[2 * n] || ids[2 * n + 1]) await window.api.families.create({ husbandId: ids[2 * n], wifeId: ids[2 * n + 1], childIds: [ids[n]] })
    }
    await window.api.settings.setDefaultRoot(ids[1])
  }, known.filter(n => n <= 31))
  await window.reload()
  await app.evaluate(({ BrowserWindow }) => { for (const window of BrowserWindow.getAllWindows()) window.hide() })
  await window.getByTestId('nav-templates').click()
  await window.getByTestId('template-oak').click()
  await window.getByTestId('template-generations').selectOption('5')
  await expect(window.getByTestId('template-preview')).toHaveAttribute('data-ready', 'true')
  await window.getByTestId('template-title').fill('Őseink a tölgyfán')
})

test.afterAll(async () => { await app?.close() })

test('sparse oak hides unknown cartouches and branches while retaining all known ancestors', async ({}, info) => {
  const preview = window.getByTestId('template-preview')
  const unknown = window.getByTestId('template-show-unknown')
  await expect(unknown).not.toBeChecked()
  await expect(preview.locator('[data-slot]')).toHaveCount(known.filter(n => n <= 31).length)
  await expect(preview.locator('[data-cell]')).toHaveCount(known.filter(n => n <= 31).length)
  await expect(preview.locator('[data-child][data-parent]')).toHaveCount(known.filter(n => n <= 31).length - 1)

  const inspectKnown = async () => preview.evaluate((element, numbers) => {
    const errors: string[] = []
    const actual = (attribute: string) => [...element.querySelectorAll(`[${attribute}]`)].map(node => Number(node.getAttribute(attribute))).sort((a, b) => a - b)
    for (const attribute of ['data-slot', 'data-cell']) {
      if (JSON.stringify(actual(attribute)) !== JSON.stringify(numbers)) errors.push(`${attribute} identities changed`)
    }
    const labels: Record<string, string> = {}
    for (const label of element.querySelectorAll('[data-slot]')) {
      const n = label.getAttribute('data-slot')!
      labels[n] = label.querySelector('title')?.textContent ?? ''
      const title = labels[n].replace(/\s/g, '')
      const visible = [...label.querySelectorAll('text')].map(text => text.textContent).join('').replace(/\s/g, '')
      if (!title || !visible.includes(title)) errors.push(`Slot ${n} loses name glyphs`)
      const cell = element.querySelector(`[data-cell="${n}"]`)!.getBoundingClientRect()
      for (const text of label.querySelectorAll('text')) {
        const transform = (text as SVGGraphicsElement).getCTM()
        if (!transform || Math.abs(Math.atan2(transform.b, transform.a)) > 0.001) errors.push(`Slot ${n} is not horizontal`)
        const bounds = text.getBoundingClientRect()
        if (bounds.left < cell.left - 0.5 || bounds.right > cell.right + 0.5 || bounds.top < cell.top - 0.5 || bounds.bottom > cell.bottom + 0.5) errors.push(`Slot ${n} exceeds its cartouche`)
      }
    }
    for (const edge of element.querySelectorAll('[data-child][data-parent]')) {
      const child = Number(edge.getAttribute('data-child'))
      const parent = Number(edge.getAttribute('data-parent'))
      if (!numbers.includes(child) || !numbers.includes(parent) || Math.floor(parent / 2) !== child) errors.push(`Invalid visible connection ${child}→${parent}`)
    }
    const cells = [...element.querySelectorAll('[data-cell]')].map(cell => ({ number: cell.getAttribute('data-cell'), rect: cell.getBoundingClientRect() }))
    for (let i = 0; i < cells.length; i++) for (const b of cells.slice(i + 1)) {
      const a = cells[i]
      if (Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left) > 0.1 && Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top) > 0.1) errors.push(`Cartouches ${a.number} and ${b.number} overlap`)
    }
    return { errors, labels }
  }, known.filter(n => n <= 31))

  const before = await inspectKnown()
  expect(before.errors).toEqual([])
  await preview.screenshot({ path: info.outputPath('oak-5-sparse-poster.png') })
  writeFileSync(info.outputPath('oak-5-sparse-poster.svg'), await preview.innerHTML(), 'utf8')

  await unknown.check()
  await expect(preview.locator('[data-slot]')).toHaveCount(31)
  await expect(preview.locator('[data-cell]')).toHaveCount(31)
  await expect(preview.locator('[data-child][data-parent]')).toHaveCount(30)
  for (const n of known.filter(n => n <= 31)) await expect(preview.locator(`[data-slot="${n}"] title`)).toHaveText(before.labels[String(n)])
  expect(await preview.locator('[data-slot] text').evaluateAll(nodes => nodes.filter(node => {
    const matrix = (node as SVGGraphicsElement).getCTM()
    return !matrix || Math.abs(Math.atan2(matrix.b, matrix.a)) > 0.001
  }).length)).toBe(0)
  await expect(preview.locator('[data-slot="31"]')).toContainText('Ismeretlen')
  await preview.screenshot({ path: info.outputPath('oak-5-unknown-poster.png') })
  writeFileSync(info.outputPath('oak-5-unknown-poster.svg'), await preview.innerHTML(), 'utf8')

  await unknown.uncheck()
  await expect(preview.locator('[data-cell]')).toHaveCount(known.filter(n => n <= 31).length)
  await expect(preview.locator('[data-child][data-parent]')).toHaveCount(known.filter(n => n <= 31).length - 1)
  const after = await inspectKnown()
  expect(after.errors).toEqual([])
  expect(after.labels).toEqual(before.labels)
})
