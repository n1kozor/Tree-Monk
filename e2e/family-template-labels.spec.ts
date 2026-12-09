import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readFileSync } from 'fs'
import { launchApp } from './helpers'

let app: ElectronApplication
let window: Page
const designs = ['oak', 'botanical', 'fan', 'archive', 'deco', 'atlas', 'cyanotype', 'chronicle']
const controls = ['template-show-title', 'template-show-name', 'template-show-generation-count']
const markers = ['[data-heading]', '[data-footer-title]', '[data-footer-subtitle]']
const customTitle = 'Örökségünk – saját családi felirat'

test.beforeAll(async () => {
  ;({ app, window } = await launchApp())
  expect(await app.evaluate(({ app }) => app.getPath('userData'))).toContain('treemonk-e2e-')
  await app.evaluate(({ BrowserWindow }) => { for (const window of BrowserWindow.getAllWindows()) window.hide() })
  await window.evaluate(async () => {
    localStorage.setItem('tm_fs_arrived_notice', '1')
    localStorage.setItem('treemonk.lang', 'hu')
    await window.api.supportInvite.markSeen()
    const root = await window.api.people.create({ givenName: 'Próba', surname: 'Kapcsoló', birthDate: '1970' })
    await window.api.settings.setDefaultRoot(root.id)
  })
  await window.reload()
  await app.evaluate(({ BrowserWindow }) => { for (const window of BrowserWindow.getAllWindows()) window.hide() })
  await window.getByTestId('nav-templates').click()
})
test.afterAll(async () => { await app?.close() })

const preview = () => window.getByTestId('template-preview')
async function selectTemplate(id: string) {
  await window.getByTestId(`template-${id}`).click()
  await expect(window.getByTestId(`template-${id}`)).toHaveAttribute('aria-pressed', 'true')
  await expect(preview()).toHaveAttribute('data-ready', 'true')
}
async function visibility(values: boolean[]) {
  for (const [index, visible] of values.entries()) await window.getByTestId(controls[index]).setChecked(visible)
}
async function expectVisibleLabels(values: boolean[]) {
  for (const [index, visible] of values.entries()) await expect(preview().locator(markers[index])).toHaveCount(visible ? 1 : 0)
}
async function expectFamily() {
  await expect(preview().locator('[data-slot]')).toHaveCount(1)
  await expect(preview().locator('[data-slot="1"] title')).toHaveText('Kapcsoló Próba')
  await expect(preview().locator('[data-slot="1"]')).toContainText('1970')
}
async function saveTo(path: string) {
  await app.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }) }, path)
}

test('all eight designs start with their available decorative labels visible', async () => {
  for (const id of designs) {
    await selectTemplate(id)
    for (const control of controls) await expect(window.getByTestId(control)).toBeChecked()
    await expect(window.getByTestId('template-show-title')).toBeEnabled()
    await expectVisibleLabels([true, id !== 'oak', id !== 'oak'])
    for (const control of controls.slice(1)) {
      if (id === 'oak') await expect(window.getByTestId(control)).toBeDisabled()
      else await expect(window.getByTestId(control)).toBeEnabled()
    }
    await expectFamily()
  }
})

test('labels toggle independently and retain the custom title and family data across designs', async () => {
  await selectTemplate('botanical')
  await visibility([true, true, true])
  await window.getByTestId('template-title').fill(customTitle)
  const familyBefore = await preview().locator('[data-slot="1"]').evaluate(element => element.outerHTML)
  for (let hidden = 0; hidden < controls.length; hidden++) {
    const state = controls.map((_, index) => index !== hidden)
    await visibility(state)
    await expectVisibleLabels(state)
    expect(await preview().locator('[data-slot="1"]').evaluate(element => element.outerHTML)).toBe(familyBefore)
    await expect(window.getByTestId('template-title')).toHaveValue(customTitle)
    if (hidden === 0) await expect(window.getByTestId('template-title')).toBeDisabled()
    else await expect(window.getByTestId('template-title')).toBeEnabled()
  }
  await visibility([false, false, false])
  for (const id of designs) {
    await selectTemplate(id)
    for (const control of controls) await expect(window.getByTestId(control)).not.toBeChecked()
    await expectVisibleLabels([false, false, false])
    await expect(window.getByTestId('template-title')).toBeDisabled()
    await expect(window.getByTestId('template-title')).toHaveValue(customTitle)
    await expectFamily()
    if (id === 'oak') for (const control of controls.slice(1)) await expect(window.getByTestId(control)).toBeDisabled()
  }
  await visibility([true, true, true])
  await expectVisibleLabels([true, true, true])
  await expect(preview().locator('[data-heading]')).toHaveText(customTitle)
  await expect(window.getByTestId('template-title')).toBeEnabled()
  await expectFamily()
})

test('hidden decorative labels still produce a real PDF and correctly sized PNG', async ({}, info) => {
  await selectTemplate('cyanotype')
  await window.getByTestId('template-generations').selectOption('7')
  await window.getByTestId('template-paper').selectOption('A4')
  await window.getByTestId('template-dpi').selectOption('150')
  await visibility([false, false, false])
  await expectVisibleLabels([false, false, false])
  const pdf = info.outputPath('labels-hidden.pdf')
  await saveTo(pdf)
  await window.getByTestId('template-save').click()
  await expect.poll(() => existsSync(pdf)).toBe(true)
  await expect(window.getByTestId('template-save')).toBeEnabled()
  expect(readFileSync(pdf).subarray(0, 5).toString()).toBe('%PDF-')
  const png = info.outputPath('labels-hidden.png')
  await saveTo(png)
  await window.getByTestId('template-save-png').click()
  await expect.poll(() => existsSync(png), { timeout: 30_000 }).toBe(true)
  await expect(window.getByTestId('template-save-png')).toBeEnabled()
  const bytes = readFileSync(png)
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  expect(bytes.readUInt32BE(16)).toBe(Math.round(210 * 150 / 25.4))
  expect(bytes.readUInt32BE(20)).toBe(Math.round(297 * 150 / 25.4))
})

test('PDF, PNG and print document bodies follow each independent visibility setting', async () => {
  await selectTemplate('botanical')
  await app.evaluate(({ ipcMain }) => {
    type DocumentFlags = { heading: boolean; templateName: boolean; generations: boolean; family: boolean; bodyLength: number }
    const state = globalThis as typeof globalThis & { labelExports?: Record<string, DocumentFlags[]> }
    state.labelExports = {}
    for (const channel of ['templates:exportPdf', 'templates:exportPng', 'templates:print']) {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, (_event, html: string) => {
        const body = /<body\b[^>]*>([\s\S]*)<\/body\s*>/i.exec(html)?.[1] ?? ''
        ;(state.labelExports![channel] ??= []).push({
          heading: /\bdata-heading[\s=]/.test(body),
          templateName: /\bdata-footer-title[\s=]/.test(body),
          generations: /\bdata-footer-subtitle[\s=]/.test(body),
          family: body.includes('data-slot="1"') && body.includes('Kapcsoló Próba') && body.includes('1970'),
          bodyLength: body.length
        })
        return null
      })
    }
  })
  const variants = [[true, true, true], [true, false, true], [false, true, false], [false, false, false]]
  const outputs = [['template-save', 'templates:exportPdf'], ['template-save-png', 'templates:exportPng'], ['template-print', 'templates:print']]
  for (const [index, flags] of variants.entries()) {
    await visibility(flags)
    await expectVisibleLabels(flags)
    for (const [button, channel] of outputs) {
      await window.getByTestId(button).click()
      await expect.poll(() => app.evaluate((_electron, channel) => (globalThis as typeof globalThis & { labelExports?: Record<string, unknown[]> }).labelExports?.[channel]?.length, channel)).toBe(index + 1)
      await expect(window.getByTestId(button)).toBeEnabled()
    }
  }
  const captured = await app.evaluate(() => (globalThis as typeof globalThis & { labelExports: Record<string, { heading: boolean; templateName: boolean; generations: boolean; family: boolean; bodyLength: number }[]> }).labelExports)
  expect(Object.keys(captured)).toHaveLength(3)
  for (const [channel, documents] of Object.entries(captured)) {
    expect(documents, channel).toHaveLength(variants.length)
    for (const [index, document] of documents.entries()) {
      expect([document.heading, document.templateName, document.generations], channel).toEqual(variants[index])
      expect(document.family, channel).toBe(true)
      expect(document.bodyLength, channel).toBeGreaterThan(1000)
    }
  }
})
