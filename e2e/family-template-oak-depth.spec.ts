import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { launchApp } from './helpers'

let app: ElectronApplication
let window: Page

test.beforeAll(async () => {
  test.setTimeout(90_000)
  ;({ app, window } = await launchApp())
  expect(await app.evaluate(({ app }) => app.getPath('userData'))).toContain('treemonk-e2e-')
  await app.evaluate(({ BrowserWindow }) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.setBackgroundThrottling(false)
      window.hide()
    }
  })
  await window.evaluate(async () => {
    localStorage.setItem('tm_fs_arrived_notice', '1')
    localStorage.setItem('treemonk.lang', 'hu')
    await window.api.supportInvite.markSeen()
    const ids = ['']
    for (let n = 1; n <= 255; n++) {
      const born = 2000 - Math.floor(Math.log2(n)) * 30
      const person = await window.api.people.create({
        givenName: n === 127 || n === 255 ? `Екатерина-${n}` : n === 128 ? 'Friedrich-Wilhelm-128' : `Ős-${String(n).padStart(3, '0')}`,
        surname: n === 64 ? 'Hosszú-Árvíztűrő-Tükörfúrógép-Családnév' : n === 127 || n === 255 ? 'Щербакова-Ёлкина' : n === 128 ? 'Schönberg-Lichtenstein' : 'Tölgyesi',
        birthDate: String(born), deathDate: n > 3 ? String(born + 78) : undefined
      })
      ids.push(person.id)
    }
    for (let n = 1; n <= 127; n++) await window.api.families.create({ husbandId: ids[n * 2], wifeId: ids[n * 2 + 1], childIds: [ids[n]] })
    await window.api.settings.setDefaultRoot(ids[1])
  })
  await window.reload()
  await app.evaluate(({ BrowserWindow }) => { for (const window of BrowserWindow.getAllWindows()) window.hide() })
  await window.getByTestId('nav-templates').click()
  await window.getByTestId('template-oak').click()
  await expect(window.getByTestId('template-preview')).toHaveAttribute('data-ready', 'true')
  await window.getByTestId('template-title').fill('Őseink a tölgyfán')
})
test.afterAll(async () => { await app?.close() })

async function checkDynamicLabels(depth: number) {
  const preview = window.getByTestId('template-preview')
  await expect(preview).toHaveAttribute('data-ready', 'true')
  await expect(preview.locator('[data-slot]')).toHaveCount(2 ** depth - 1)
  await expect(preview.locator('[data-cell]')).toHaveCount(2 ** depth - 1)
  await expect(preview.locator('[data-child][data-parent]')).toHaveCount(2 ** depth - 2)
  await expect(preview.locator('svg[role="img"]')).toHaveAttribute('viewBox', '0 0 3600 2400')
  const errors = await preview.evaluate(async element => {
    await document.fonts.ready
    const errors: string[] = []
    const compact = (value: string | null | undefined) => (value ?? '').replace(/\s/g, '')
    for (const label of element.querySelectorAll('[data-slot]')) {
      const number = label.getAttribute('data-slot')
      const title = compact(label.querySelector('title')?.textContent)
      const visible = compact([...label.querySelectorAll('text')].map(text => text.textContent).join(''))
      if (!title || !visible.includes(title)) errors.push(`Slot ${number} loses name glyphs`)
      const cell = element.querySelector(`[data-cell="${number}"]`)?.getBoundingClientRect()
      if (!cell) { errors.push(`Slot ${number} has no cell`); continue }
      for (const text of label.querySelectorAll('text')) {
        const transform = (text as SVGGraphicsElement).getCTM()
        if (!transform || Math.abs(Math.atan2(transform.b, transform.a)) > 0.001) errors.push(`Slot ${number} is not horizontal`)
        const bounds = text.getBoundingClientRect()
        if (bounds.left < cell.left - 0.5 || bounds.right > cell.right + 0.5 || bounds.top < cell.top - 0.5 || bounds.bottom > cell.bottom + 0.5) errors.push(`Slot ${number} exceeds its cartouche: ${text.textContent}`)
      }
    }
    const cells = [...element.querySelectorAll('[data-cell]')].map(cell => ({
      number: cell.getAttribute('data-cell'),
      x: Number(cell.getAttribute('x')), y: Number(cell.getAttribute('y')),
      width: Number(cell.getAttribute('width')), height: Number(cell.getAttribute('height'))
    }))
    for (let i = 0; i < cells.length; i++) {
      const a = cells[i]
      if (a.x < 0 || a.y < 0 || a.x + a.width > 3600 || a.y + a.height > 2400 || a.width <= 0 || a.height <= 0) errors.push(`Cartouche ${a.number} is outside the poster`)
      for (const b of cells.slice(i + 1)) {
        const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
        const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
        if (overlapX > 0.1 && overlapY > 0.1) errors.push(`Cartouches ${a.number} and ${b.number} overlap`)
      }
    }
    const parents = new Set<number>()
    const textBounds = [...element.querySelectorAll('[data-slot] text')].map(text => ({
      slot: Number(text.closest('[data-slot]')?.getAttribute('data-slot')),
      rect: text.getBoundingClientRect()
    }))
    for (const edge of element.querySelectorAll('[data-child][data-parent]')) {
      const child = Number(edge.getAttribute('data-child'))
      const parent = Number(edge.getAttribute('data-parent'))
      if (Math.floor(parent / 2) !== child || parents.has(parent)) errors.push(`Invalid parent connection ${child}→${parent}`)
      parents.add(parent)
      const path = edge as SVGPathElement
      const bounds = path.getBBox()
      const length = path.getTotalLength()
      if (![bounds.x, bounds.y, bounds.width, bounds.height, length].every(Number.isFinite) || length <= 0 || bounds.x < 0 || bounds.y < 0 || bounds.x + bounds.width > 3600 || bounds.y + bounds.height > 2400) errors.push(`Invalid route bounds ${child}→${parent}`)
      const screen = path.getScreenCTM()
      const rect = path.getBoundingClientRect()
      const candidates = textBounds.filter(text => text.slot !== child && text.slot !== parent && text.rect.left < rect.right && text.rect.right > rect.left && text.rect.top < rect.bottom && text.rect.bottom > rect.top)
      if (screen && candidates.length) for (let distance = 0; distance <= length; distance += 4) {
        const point = path.getPointAtLength(distance).matrixTransform(screen)
        const crossed = candidates.find(text => point.x > text.rect.left + 0.1 && point.x < text.rect.right - 0.1 && point.y > text.rect.top + 0.1 && point.y < text.rect.bottom - 0.1)
        if (crossed) { errors.push(`Connection ${child}→${parent} crosses slot ${crossed.slot} text`); break }
      }
    }
    return errors
  })
  expect(errors).toEqual([])
}
async function saveTo(path: string) {
  await app.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }) }, path)
}

test('oak keeps its original artwork and uses horizontal nonoverlapping cartouches at five generations', async ({}, info) => {
  test.setTimeout(90_000)
  const preview = window.getByTestId('template-preview')
  await expect(window.getByTestId('template-generations')).toBeEnabled()
  await expect(window.getByTestId('template-generations')).toHaveValue('4')
  await expect(preview.locator('[data-slot]')).toHaveCount(15)
  await expect(preview.locator('svg[role="img"]')).toHaveAttribute('viewBox', '0 0 1536 1024')
  await expect(window.getByTestId('template-show-name')).toBeDisabled()
  await expect(window.getByTestId('template-show-generation-count')).toBeDisabled()
  await preview.evaluate(element => {
    (window as Window & { originalOakArt?: string | null }).originalOakArt = element.querySelector('image')?.getAttribute('href')
  })
  for (const depth of [5]) {
    await window.getByTestId('template-generations').selectOption(String(depth))
    await checkDynamicLabels(depth)
    expect(await preview.evaluate(element => element.querySelector('image')?.getAttribute('href') === (window as Window & { originalOakArt?: string | null }).originalOakArt)).toBe(false)
    await expect(preview.locator('[data-footer-title], [data-footer-subtitle]')).toHaveCount(0)
    if (depth >= 7) await expect(preview.locator('[data-slot="127"]')).toContainText('Щербакова-Ёлкина')
    if (depth === 8) await expect(preview.locator('[data-slot="128"]')).toContainText('Friedrich-Wilhelm-128')
    // Export through the application's offscreen renderer: hidden native
    // windows can suspend screenshot composition despite active DOM timers.
    await window.getByTestId('template-paper').selectOption('A4')
    await window.getByTestId('template-dpi').selectOption('150')
    writeFileSync(info.outputPath(`oak-${depth}-poster.svg`), await preview.innerHTML(), 'utf8')
    const poster = info.outputPath(`oak-${depth}-poster.png`)
    await saveTo(poster)
    await window.getByTestId('template-save-png').click()
    await expect.poll(() => existsSync(poster), { timeout: 30_000 }).toBe(true)
    await expect(window.getByTestId('template-save-png')).toBeEnabled()
  }
  await window.getByTestId('template-generations').selectOption('4')
  await expect(preview).toHaveAttribute('data-ready', 'true')
  await expect(preview.locator('[data-slot]')).toHaveCount(15)
  await expect(preview.locator('svg[role="img"]')).toHaveAttribute('viewBox', '0 0 1536 1024')
  expect(await preview.evaluate(element => element.querySelector('image')?.getAttribute('href') === (window as Window & { originalOakArt?: string | null }).originalOakArt)).toBe(true)
})

for (const depth of [5]) test(`oak exports all ${2 ** depth - 1} ancestors at ${depth} generations to PDF and PNG`, async ({}, info) => {
  await window.getByTestId('template-oak').click()
  await window.getByTestId('template-generations').selectOption(String(depth))
  await window.getByTestId('template-paper').selectOption('A1')
  await checkDynamicLabels(depth)
  const pdf = info.outputPath(`oak-${depth}-A1.pdf`)
  await saveTo(pdf)
  await window.getByTestId('template-save').click()
  await expect.poll(() => existsSync(pdf), { timeout: 30_000 }).toBe(true)
  await expect(window.getByTestId('template-save')).toBeEnabled()
  expect(readFileSync(pdf).subarray(0, 5).toString()).toBe('%PDF-')
  await window.getByTestId('template-paper').selectOption('A4')
  await window.getByTestId('template-dpi').selectOption('150')
  const png = info.outputPath(`oak-${depth}-A4-150dpi.png`)
  await saveTo(png)
  await window.getByTestId('template-save-png').click()
  await expect.poll(() => existsSync(png), { timeout: 30_000 }).toBe(true)
  await expect(window.getByTestId('template-save-png')).toBeEnabled()
  const bytes = readFileSync(png)
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  expect(bytes.readUInt32BE(16)).toBe(Math.round(297 * 150 / 25.4))
  expect(bytes.readUInt32BE(20)).toBe(Math.round(210 * 150 / 25.4))
  const uniqueColors = await app.evaluate(({ nativeImage }, path) => {
    const bitmap = nativeImage.createFromPath(path).toBitmap()
    const colors = new Set<number>()
    for (let i = 0; i + 4 <= bitmap.length; i += 4000) colors.add(bitmap.readUInt32LE(i))
    return colors.size
  }, png)
  expect(uniqueColors).toBeGreaterThan(10)
})
