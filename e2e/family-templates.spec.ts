import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readFileSync } from 'fs'
import { launchApp } from './helpers'

let app: ElectronApplication
let window: Page

test.beforeAll(async () => {
  ;({ app, window } = await launchApp())
  expect(await app.evaluate(({ app }) => app.getPath('userData'))).toContain('treemonk-e2e-')
  await window.evaluate(async () => {
    localStorage.setItem('tm_fs_arrived_notice', '1')
    await window.api.supportInvite.markSeen()
    const ids: string[] = ['']
    const surnames = ['Kővári', 'Farkas', 'Tóth', 'Szűcs', 'Ötvös', 'Bánffy', 'Csepreghy']
    for (let n = 1; n <= 127; n++) {
      const born = 2000 - Math.floor(Math.log2(n)) * 30
      const p = await window.api.people.create({ givenName: `${n === 1 ? 'Ágnes' : n % 2 ? 'Ilona' : 'Mihály'}-${String(n).padStart(3, '0')}`, surname: n === 64 ? 'Hosszú-Árvíztűrő-Tükörfúrógép-Családnév' : surnames[(n - 1) % surnames.length], birthDate: String(born), deathDate: n > 3 ? String(born + 78) : undefined })
      ids.push(p.id)
    }
    for (let n = 1; n <= 63; n++) await window.api.families.create({ childIds: [ids[n]], husbandId: ids[n * 2], wifeId: ids[n * 2 + 1] })
    await window.api.people.create({ givenName: 'NoParents', surname: 'Empty' })
  })
  await window.reload()
  await window.getByTestId('nav-templates').click()
})
test.afterAll(async () => { await app?.close() })

async function choosePerson(query = 'Ágnes-001') {
  await window.getByTestId('template-person').click()
  await window.getByRole('dialog').getByRole('textbox').fill(query)
  await window.getByTestId('existing-person-list').getByRole('button').first().click()
}
async function prepare(template: string) {
  await window.getByTestId('nav-templates').click()
  await choosePerson()
  await window.getByTestId(`template-${template}`).click()
  await expect(window.getByTestId('template-preview')).toHaveAttribute('data-ready', 'true')
}
async function saveTo(path: string) {
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, path)
}

test('all approved templates save printable PDFs with the current font embedded', async ({}, info) => {
  await prepare('botanical')
  await expect(window.getByTestId('template-generations')).toHaveValue('7')
  await expect(window.getByTestId('template-paper')).toHaveValue('A1')
  await prepare('oak')
  await window.getByTestId('template-title').fill('Őseink & család <2026>')
  for (const id of ['oak', 'botanical', 'fan']) {
    await window.getByTestId(`template-${id}`).click()
    if (id !== 'oak') await window.getByTestId('template-generations').selectOption('4')
    await window.getByTestId('template-paper').selectOption('A3')
    const preview = window.getByTestId('template-preview')
    await expect(preview).toHaveAttribute('data-ready', 'true')
    await expect.poll(async () => preview.evaluate(el => {
      const bounds = el.getBoundingClientRect()
      return bounds.bottom <= innerHeight + 1 && bounds.right <= innerWidth + 1
    })).toBe(true)
    await expect(preview.locator('[data-slot]')).toHaveCount(15)
    await expect(preview.locator('[data-slot="1"]')).toContainText('Ágnes-001')
    expect((await preview.locator('style').allTextContents()).some(css => css.includes('data:font/')), 'preview embeds font data').toBe(true)
    const file = info.outputPath(`${id}-A3.pdf`)
    await saveTo(file)
    await window.screenshot({ path: info.outputPath(`${id}-preview.png`) })
    await window.getByTestId('template-save').click()
    await expect.poll(() => existsSync(file)).toBe(true)
    await expect(window.getByTestId('template-save')).toBeEnabled()
    expect(readFileSync(file).subarray(0, 5).toString()).toBe('%PDF-')
  }
})

test('seven generations preserve all 127 names on true arcs with loaded fonts', async ({}, info) => {
  test.setTimeout(120_000)
  await prepare('botanical')
  await window.getByTestId('template-generations').selectOption('7')
  await expect(window.getByTestId('template-paper')).toHaveValue('A1')
  const preview = window.getByTestId('template-preview')
  const fonts = await window.getByTestId('template-font').locator('option').evaluateAll(options => options.map(o => (o as HTMLOptionElement).value))
  expect(fonts.length).toBeGreaterThanOrEqual(4)
  for (const template of ['botanical', 'fan']) {
    await window.getByTestId(`template-${template}`).click()
    await window.getByTestId('template-generations').selectOption('7')
    for (const font of fonts) {
      await window.getByTestId('template-font').selectOption(font)
      await expect(preview).toHaveAttribute('data-ready', 'true')
      await expect(preview.locator('[data-slot]')).toHaveCount(127)
      await expect(preview.locator('[data-slot="127"]')).toContainText('Ilona-127')
      const errors = await preview.evaluate(async el => {
        await document.fonts.ready
        const errors: string[] = []
        const compact = (value: string | null) => (value ?? '').replace(/\s/g, '')
        for (const slot of el.querySelectorAll('[data-slot]')) {
          const number = slot.getAttribute('data-slot')
          const title = compact(slot.querySelector('title')?.textContent ?? '')
          const visible = compact(Array.from(slot.querySelectorAll('text')).map(t => t.textContent).join(''))
          if (!title || !visible.includes(title)) errors.push(`Slot ${number} loses name glyphs: ${title} / ${visible}`)
          if (number === '1') continue
          const paths = slot.querySelectorAll<SVGTextPathElement>('textPath')
          if (!paths.length) errors.push(`Slot ${number} has no curved label`)
          for (const textPath of paths) {
            const href = textPath.getAttribute('href') || textPath.getAttribute('xlink:href') || ''
            const arc = el.querySelector<SVGPathElement>(`[id="${href.slice(1)}"]`)
            if (!arc || !/[Aa]/.test(arc.getAttribute('d') ?? '')) errors.push(`Slot ${number} has no arc`)
            else if (textPath.getComputedTextLength() > arc.getTotalLength() + 1) errors.push(`Slot ${number}: "${textPath.textContent}" width ${textPath.getComputedTextLength().toFixed(1)} exceeds arc ${arc.getTotalLength().toFixed(1)}`)
          }
        }
        return errors
      })
      expect(errors, `${template}: ${font}`).toEqual([])
    }
    await window.screenshot({ path: info.outputPath(`${template}-seven-generations.png`) })
    const file = info.outputPath(`${template}-7-A1.pdf`)
    await saveTo(file)
    await window.getByTestId('template-save').click()
    await expect.poll(() => existsSync(file)).toBe(true)
    await expect(window.getByTestId('template-save')).toBeEnabled()
  }
  await window.getByTestId('template-fan').click()
  await window.getByTestId('template-generations').selectOption('7')
  await expect(preview.locator('[data-slot]')).toHaveCount(127)
  expect(await preview.locator('[data-slot="127"] textPath').count()).toBeGreaterThan(0)
  await window.getByTestId('template-generations').selectOption('8')
  await expect(preview.locator('[data-sector]')).toHaveCount(254)
  await window.getByRole('checkbox', { name: 'Ismeretlen ősök megjelölése' }).check()
  await expect(preview.locator('[data-slot]')).toHaveCount(255)
  await window.getByRole('checkbox', { name: 'Ismeretlen ősök megjelölése' }).uncheck()
  await expect(preview.locator('[data-slot]')).toHaveCount(127)
  await window.getByTestId('template-generations').selectOption('4')
  await expect(preview.locator('[data-slot]')).toHaveCount(15)
  await expect(preview.locator('[data-slot="127"]')).toHaveCount(0)
})

test('PNG export writes the requested resolution and survives cancellation', async ({}, info) => {
  await prepare('botanical')
  await window.getByTestId('template-generations').selectOption('7')
  await window.getByTestId('template-paper').selectOption('A4')
  await window.getByTestId('template-dpi').selectOption('150')
  const file = info.outputPath('botanical-A4-150dpi.png')
  await saveTo(file)
  await window.getByTestId('template-save-png').click()
  await expect.poll(() => existsSync(file), { timeout: 30_000 }).toBe(true)
  await expect(window.getByTestId('template-save-png')).toBeEnabled()
  const png = readFileSync(file)
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  expect(png.toString('ascii', 12, 16)).toBe('IHDR')
  expect(png.readUInt32BE(16)).toBe(Math.round(210 * 150 / 25.4))
  expect(png.readUInt32BE(20)).toBe(Math.round(297 * 150 / 25.4))
  let density: { x: number; y: number; unit: number } | undefined
  for (let offset = 8; offset + 12 <= png.length;) {
    const length = png.readUInt32BE(offset)
    if (png.toString('ascii', offset + 4, offset + 8) === 'pHYs') density = { x: png.readUInt32BE(offset + 8), y: png.readUInt32BE(offset + 12), unit: png[offset + 16] }
    offset += length + 12
  }
  expect(density).toEqual({ x: Math.round(150 / 0.0254), y: Math.round(150 / 0.0254), unit: 1 })
  const image = await app.evaluate(({ nativeImage }, path) => {
    const rendered = nativeImage.createFromPath(path)
    const bitmap = rendered.toBitmap()
    const colors = new Set<number>()
    for (let offset = 0; offset + 4 <= bitmap.length; offset += 4000) colors.add(bitmap.readUInt32LE(offset))
    return { empty: rendered.isEmpty(), colors: colors.size }
  }, file)
  expect(image.empty).toBe(false)
  expect(image.colors).toBeGreaterThan(10)
  const cancelled = info.outputPath('cancelled.png')
  await app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: true, filePath: path }) }, cancelled)
  await window.getByTestId('template-save-png').click()
  await expect(window.getByTestId('template-save-png')).toBeEnabled()
  expect(existsSync(cancelled)).toBe(false)
})

test('print uses embedded artwork, fonts and a non-silent native print dialog', async () => {
  await prepare('fan')
  await window.getByTestId('template-generations').selectOption('7')
  await window.getByTestId('template-paper').selectOption('A4')
  // Capture the native print request without sending test pages to a printer.
  await app.evaluate(({ app }) => {
    const state = globalThis as typeof globalThis & { templatePrint?: { silent?: boolean; pageSize?: unknown; landscape?: boolean; html: string } }
    app.once('browser-window-created', (_event, win) => {
      win.webContents.print = (options, callback) => {
        void win.webContents.executeJavaScript('document.documentElement.outerHTML').then((html: string) => {
          state.templatePrint = { ...options, html }
          callback?.(false, 'cancelled')
        })
      }
    })
  })
  await window.getByTestId('template-print').click()
  await expect(window.getByTestId('template-print')).toBeEnabled()
  const job = await app.evaluate(() => (globalThis as typeof globalThis & { templatePrint?: { silent?: boolean; pageSize?: unknown; landscape?: boolean; html: string } }).templatePrint)
  expect(job?.silent).toBe(false)
  expect(job?.pageSize).toBe('A4')
  expect(job?.landscape).toBe(true)
  expect(job?.html.includes('Ágnes-001'), 'print includes selected root').toBe(true)
  expect(job?.html.includes('data:image/png;base64,'), 'print embeds artwork').toBe(true)
  expect(job?.html.includes('data:font/'), 'print embeds fonts').toBe(true)
  expect(job?.html.includes('textPath'), 'print preserves curved labels').toBe(true)
  expect(job?.html.includes('file://'), 'print has no local file dependencies').toBe(false)
})

test('unknown slots, navigation, cancellation and small-window export controls remain usable', async () => {
  await prepare('fan')
  await window.getByTestId('template-generations').selectOption('7')
  await window.getByTestId('template-paper').selectOption('A4')
  await window.getByTestId('nav-people').click()
  await window.getByTestId('nav-templates').click()
  await expect(window.getByTestId('template-fan')).toHaveAttribute('aria-pressed', 'true')
  await expect(window.getByTestId('template-paper')).toHaveValue('A4')
  await expect(window.getByTestId('template-generations')).toHaveValue('7')
  await choosePerson('NoParents')
  await expect(window.getByTestId('template-preview').locator('[data-slot]')).toHaveCount(1)
  await expect(window.getByTestId('template-preview')).toContainText('NoParents')
  await expect(window.getByTestId('template-preview')).not.toContainText('Ágnes-001')
  await app.evaluate(({ dialog }) => { dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' }) })
  await window.getByTestId('template-save').click()
  await expect(window.getByTestId('template-save')).toBeEnabled()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.isVisible())!.setContentSize(1024, 680))
  await expect(window.getByTestId('template-save')).toBeInViewport()
  await expect(window.getByTestId('template-save-png')).toBeInViewport()
  await expect(window.getByTestId('template-print')).toBeInViewport()
})
