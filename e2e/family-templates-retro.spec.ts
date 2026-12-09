import { test, expect, type ElectronApplication, type Page, type Locator } from '@playwright/test'
import { existsSync, readFileSync } from 'fs'
import { launchApp } from './helpers'

const designs = [
  { id: 'archive', depth: 5 }, { id: 'deco', depth: 7 }, { id: 'atlas', depth: 5 },
  { id: 'cyanotype', depth: 7 }, { id: 'chronicle', depth: 5 }
] as const
let app: ElectronApplication
let window: Page

test.beforeAll(async () => {
  test.setTimeout(90_000)
  ;({ app, window } = await launchApp())
  expect(await app.evaluate(({ app }) => app.getPath('userData'))).toContain('treemonk-e2e-')
  await app.evaluate(({ BrowserWindow }) => { for (const window of BrowserWindow.getAllWindows()) { window.webContents.setBackgroundThrottling(false); window.hide() } })
  await window.evaluate(async () => {
    localStorage.setItem('tm_fs_arrived_notice', '1')
    localStorage.setItem('treemonk.lang', 'hu')
    await window.api.supportInvite.markSeen()
    const ids = ['']
    const surnames = ['Kővári', 'Farkas', 'Tóth', 'Szűcs', 'Ötvös', 'Bánffy', 'Csepreghy']
    for (let n = 1; n <= 255; n++) {
      const born = 2000 - Math.floor(Math.log2(n)) * 30
      const p = await window.api.people.create({
        givenName: n === 65 ? 'Tamás' : n === 127 ? 'Александра-127' : n === 128 ? 'Friedrich-Wilhelm-128' : `${n === 1 ? 'Ágnes' : n % 2 ? 'Ilona' : 'Mihály'}-${String(n).padStart(3, '0')}`,
        surname: n === 65 ? 'Bírók' : n === 64 ? 'Hosszú-Árvíztűrő-Tükörfúrógép-Családnév' : n === 127 ? 'Щербакова-Ёлкина' : n === 128 ? 'Schönberg-Lichtenstein' : surnames[(n - 1) % surnames.length],
        birthDate: String(born), deathDate: n > 3 ? String(born + 78) : undefined
      })
      ids.push(p.id)
    }
    for (let n = 1; n <= 127; n++) await window.api.families.create({ childIds: [ids[n]], husbandId: ids[n * 2], wifeId: ids[n * 2 + 1] })
    await window.api.settings.setDefaultRoot(ids[1])
  })
  await window.reload()
  await window.getByTestId('nav-templates').click()
})
test.afterAll(async () => { await app?.close() })

async function saveTo(path: string) {
  await app.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }) }, path)
}
async function assertLabelsFit(preview: Locator, rectangular: boolean) {
  const errors = await preview.evaluate(async (element, rectangular) => {
    await document.fonts.ready
    const errors: string[] = []
    const compact = (text: string | null | undefined) => (text ?? '').replace(/\s/g, '')
    const art = element.querySelector<SVGSVGElement>('svg[role="img"]')!
    const artBounds = art.getBoundingClientRect()
    for (const text of art.querySelectorAll('text')) {
      const bounds = text.getBoundingClientRect()
      if (bounds.left < artBounds.left - 0.5 || bounds.right > artBounds.right + 0.5 || bounds.top < artBounds.top - 0.5 || bounds.bottom > artBounds.bottom + 0.5) errors.push(`Text outside artwork: ${text.textContent}`)
    }
    for (const label of element.querySelectorAll('[data-slot]')) {
      const n = label.getAttribute('data-slot')
      const title = compact(label.querySelector('title')?.textContent)
      const visible = compact([...label.querySelectorAll('text')].map(text => text.textContent).join(''))
      if (!title || !visible.includes(title)) errors.push(`Slot ${n} loses name glyphs`)
      const nameLines = [...label.querySelectorAll('textPath, tspan')].filter(line => line.closest('text')?.getAttribute('font-weight') === '600' && line.getAttribute('font-weight') !== '400')
      const words = nameLines.flatMap(line => (line.textContent ?? '').trim().split(/\s+/))
      if (words.join('|') !== label.querySelector('title')?.textContent?.trim().split(/\s+/).join('|')) errors.push(`Slot ${n} splits a name inside a word`)
      if (rectangular) {
        const cell = element.querySelector(`[data-cell="${n}"]`)?.getBoundingClientRect()
        if (!cell) { errors.push(`Slot ${n} has no cell`); continue }
        for (const text of label.querySelectorAll('text')) {
          const bounds = text.getBoundingClientRect()
          if (bounds.left < cell.left - 0.5 || bounds.right > cell.right + 0.5 || bounds.top < cell.top - 0.5 || bounds.bottom > cell.bottom + 0.5) errors.push(`Slot ${n} label exceeds its cell: ${text.textContent}`)
        }
      } else if (n !== '1') {
        const paths = label.querySelectorAll<SVGTextPathElement>('textPath')
        if (!paths.length) errors.push(`Slot ${n} has no curved label`)
        for (const textPath of paths) {
          const href = textPath.getAttribute('href') || textPath.getAttribute('xlink:href') || ''
          const path = element.querySelector<SVGPathElement>(`[id="${href.slice(1)}"]`)
          if (!path || !/[Aa]/.test(path.getAttribute('d') ?? '')) errors.push(`Slot ${n} has no arc`)
          else if (textPath.getComputedTextLength() > path.getTotalLength() + 1) errors.push(`Slot ${n} exceeds its arc: ${textPath.textContent}`)
        }
      }
    }
    return errors
  }, rectangular)
  expect(errors).toEqual([])
}
function assertPng(path: string, portrait: boolean) {
  const png = readFileSync(path)
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  expect(png.toString('ascii', 12, 16)).toBe('IHDR')
  expect(png.readUInt32BE(16)).toBe(Math.round((portrait ? 210 : 297) * 150 / 25.4))
  expect(png.readUInt32BE(20)).toBe(Math.round((portrait ? 297 : 210) * 150 / 25.4))
  let density: number[] | undefined
  for (let offset = 8; offset + 12 <= png.length;) {
    const length = png.readUInt32BE(offset)
    if (png.toString('ascii', offset + 4, offset + 8) === 'pHYs') density = [png.readUInt32BE(offset + 8), png.readUInt32BE(offset + 12), png[offset + 16]]
    offset += length + 12
  }
  expect(density).toEqual([Math.round(150 / 0.0254), Math.round(150 / 0.0254), 1])
}

for (const [index, design] of designs.entries()) test(`${design.id} lays out 4–8 generations and exports its actual PDF and PNG`, async ({}, info) => {
  test.setTimeout(90_000)
  await window.getByTestId(`template-${design.id}`).click()
  await expect(window.getByTestId('template-generations')).toHaveValue(String(design.depth))
  await window.getByTestId('template-title').fill('Őseink — Unsere Familiengeschichte — Семейная летопись')
  const preview = window.getByTestId('template-preview')
  const fonts = await window.getByTestId('template-font').locator('option').evaluateAll(options => options.map(option => (option as HTMLOptionElement).value))
  const rectangular = ['archive', 'atlas', 'chronicle'].includes(design.id)
  for (const [depthIndex, depth] of [4, 7, 8].entries()) {
    await window.getByTestId('template-generations').selectOption(String(depth))
    await window.getByTestId('template-font').selectOption(fonts[(index + depthIndex) % fonts.length])
    await expect(preview).toHaveAttribute('data-ready', 'true')
    await expect(preview.locator('[data-slot]')).toHaveCount(2 ** depth - 1)
    await expect(preview.locator(rectangular ? '[data-cell]' : '[data-sector]')).toHaveCount(2 ** depth - (rectangular ? 1 : 2))
    await assertLabelsFit(preview, rectangular)
    if (depth >= 7) await window.screenshot({ path: info.outputPath(`${design.id}-${depth}-preview.png`) })
  }
  await window.getByTestId('template-generations').selectOption('7')
  await window.getByTestId('template-paper').selectOption('A1')
  await expect(preview.locator('[data-slot="127"]')).toContainText('Щербакова-Ёлкина')
  const pdf = info.outputPath(`${design.id}-7-A1.pdf`)
  await saveTo(pdf)
  await expect(window.getByTestId(`template-${design.id}`)).toHaveAttribute('aria-pressed', 'true')
  await window.getByTestId('template-save').click()
  await expect.poll(() => existsSync(pdf), { timeout: 30_000 }).toBe(true)
  await expect(window.getByTestId('template-save')).toBeEnabled()
  expect(readFileSync(pdf).subarray(0, 5).toString()).toBe('%PDF-')
  await window.getByTestId('template-generations').selectOption('8')
  await window.getByTestId('template-paper').selectOption('A4')
  await window.getByTestId('template-dpi').selectOption('150')
  const png = info.outputPath(`${design.id}-8-A4-150dpi.png`)
  await saveTo(png)
  await expect(window.getByTestId(`template-${design.id}`)).toHaveAttribute('aria-pressed', 'true')
  await window.getByTestId('template-save-png').click()
  await expect.poll(() => existsSync(png), { timeout: 30_000 }).toBe(true)
  await expect(window.getByTestId('template-save-png')).toBeEnabled()
  assertPng(png, design.id === 'cyanotype')
  const colors = await app.evaluate(({ nativeImage }, path) => {
    const image = nativeImage.createFromPath(path).toBitmap()
    const colors = new Set<number>()
    for (let i = 0; i + 4 <= image.length; i += 4000) colors.add(image.readUInt32LE(i))
    return colors.size
  }, png)
  expect(colors).toBeGreaterThan(10)
})

test('Russian headings and Cyrillic relatives export with every selected typeface', async ({}, info) => {
  test.setTimeout(90_000)
  await window.evaluate(() => localStorage.setItem('treemonk.lang', 'ru'))
  await window.reload()
  await window.getByTestId('nav-templates').click()
  await window.getByTestId('template-cyanotype').click()
  await window.getByTestId('template-generations').selectOption('7')
  await window.getByTestId('template-paper').selectOption('A1')
  await window.getByTestId('template-title').fill('Семейная летопись Щербаковой-Ёлкиной: предки и потомки')
  const preview = window.getByTestId('template-preview')
  const fonts = await window.getByTestId('template-font').locator('option').evaluateAll(options => options.map(option => (option as HTMLOptionElement).value))
  for (const font of fonts) {
    await window.getByTestId('template-font').selectOption(font)
    await expect(preview).toHaveAttribute('data-ready', 'true')
    await assertLabelsFit(preview, false)
    expect((await preview.locator('style').allTextContents()).some(css => css.includes('data:font/')), font).toBe(true)
    const pdf = info.outputPath(`cyrillic-${font}.pdf`)
    await saveTo(pdf)
    await window.getByTestId('template-save').click()
    await expect.poll(() => existsSync(pdf), { timeout: 30_000 }).toBe(true)
    await expect(window.getByTestId('template-save')).toBeEnabled()
  }
  await window.screenshot({ path: info.outputPath('cyanotype-russian-preview.png') })
})

test('new circular and rectangular designs dispatch the correct native print orientation', async () => {
  for (const id of ['cyanotype', 'atlas']) {
    await window.getByTestId(`template-${id}`).click()
    await window.getByTestId('template-generations').selectOption('7')
    await window.getByTestId('template-paper').selectOption('A1')
    await app.evaluate(({ app }) => {
      const state = globalThis as typeof globalThis & { retroPrint?: { silent?: boolean; pageSize?: unknown; landscape?: boolean; fonts: boolean; localFiles: boolean } }
      state.retroPrint = undefined
      app.once('browser-window-created', (_event, win) => {
        win.webContents.print = (options, callback) => {
          void win.webContents.executeJavaScript('document.documentElement.outerHTML').then((html: string) => {
            state.retroPrint = { ...options, fonts: html.includes('data:font/'), localFiles: html.includes('file://') }
            callback?.(false, 'cancelled')
          })
        }
      })
    })
    await window.getByTestId('template-print').click()
    await expect(window.getByTestId('template-print')).toBeEnabled()
    const job = await app.evaluate(() => (globalThis as typeof globalThis & { retroPrint?: { silent?: boolean; pageSize?: unknown; landscape?: boolean; fonts: boolean; localFiles: boolean } }).retroPrint)
    expect(job).toMatchObject({ silent: false, pageSize: 'A1', landscape: id !== 'cyanotype', fonts: true, localFiles: false })
  }
})

test('native PDF and PNG save dialogs follow the selected Hungarian and Russian language', async () => {
  await app.evaluate(({ dialog }) => {
    const state = globalThis as typeof globalThis & { retroSaveDialog?: { title?: string; filters?: { name: string; extensions: string[] }[] } }
    dialog.showSaveDialog = async (...args) => {
      const options = args[args.length - 1] as { title?: string; filters?: { name: string; extensions: string[] }[] }
      state.retroSaveDialog = { title: options.title, filters: options.filters }
      return { canceled: true, filePath: '' }
    }
  })
  for (const language of ['hu', 'ru'] as const) {
    await window.evaluate(language => window.api.app.setLanguage(language), language)
    for (const format of ['PDF', 'PNG'] as const) {
      await app.evaluate(() => { (globalThis as typeof globalThis & { retroSaveDialog?: unknown }).retroSaveDialog = undefined })
      const button = window.getByTestId(format === 'PDF' ? 'template-save' : 'template-save-png')
      await button.click()
      const expected = language === 'hu' ? `Családfa mentése ${format}-be` : `Сохранить родословную в ${format}`
      await expect.poll(() => app.evaluate(() => (globalThis as typeof globalThis & { retroSaveDialog?: { title?: string } }).retroSaveDialog?.title)).toBe(expected)
      await expect(button).toBeEnabled()
      const options = await app.evaluate(() => (globalThis as typeof globalThis & { retroSaveDialog?: { filters?: { name: string; extensions: string[] }[] } }).retroSaveDialog)
      expect(options?.filters?.[0].name).toContain(format)
      expect(options?.filters?.[0].extensions).toEqual([format.toLowerCase()])
    }
  }
})
