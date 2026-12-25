import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { execFileSync } from 'child_process'
import { launchApp, pick } from './helpers'

let app: ElectronApplication, window: Page
let ids: string[]
const names = ['Kovács Miklós', 'Első Anna', 'Második Mária', 'Gyermek Péter', 'Gyermek Éva', 'Após János', 'Anyós Ilona', 'Különálló Lajos']
test.beforeAll(async () => {
  ;({ app, window } = await launchApp())
  expect(await app.evaluate(({ app }) => app.getPath('userData'))).toContain('treemonk-e2e-')
  ids = await window.evaluate(async names => {
    localStorage.setItem('tm_fs_arrived_notice', '1'); localStorage.setItem('treemonk.lang', 'hu')
    await window.api.supportInvite.markSeen()
    const ids: string[] = []
    for (const [index, name] of names.entries()) {
      const [surname, givenName] = name.split(' ')
      ids.push((await window.api.people.create({ surname, givenName, sex: index % 2 ? 'F' : 'M', birthDate: String(1920 + index * 6), deceased: index > 4 })).id)
    }
    await window.api.families.create({ husbandId: ids[0], wifeId: ids[1], childIds: [ids[3]], marriageDate: '1941' })
    await window.api.families.create({ husbandId: ids[0], wifeId: ids[2], childIds: [ids[4]], marriageDate: '1952' })
    await window.api.families.create({ husbandId: ids[5], wifeId: ids[6], childIds: [ids[2]], marriageDate: '1910' })
    await window.api.settings.setDefaultRoot(ids[0])
    return ids
  }, names)
  await window.reload()
  await window.getByTestId('nav-tree').click()
  await window.getByTestId('tree-view-whole').click()
  await window.getByTestId('tree-look').click()
  await expect(window.getByTestId('whole-tree')).toHaveAttribute('data-ready', 'true')
})
test.afterAll(async () => { await app?.close() })
async function saveTo(path: string) { await app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }) }, path) }
async function capture(path: string) {
  const png = await app.evaluate(async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'))
  writeFileSync(path, Buffer.from(png, 'base64'))
}
/** Reads a PDF with whichever library the Python at hand has. */
const READ_PDF = `
import json, sys
try:
    import pdfplumber
    pages = pdfplumber.open(sys.argv[1]).pages
    width = float(pages[0].width)
    text = [page.extract_text() or "" for page in pages]
except ImportError:
    import pymupdf
    pages = pymupdf.open(sys.argv[1])
    width = pages[0].rect.width
    text = [page.get_text() for page in pages]
print(json.dumps({"pages": len(pages), "width": width, "text": " ".join(text)}))
`
function auditPdf(path: string): { pages: number; width: number; text: string } {
  return JSON.parse(execFileSync(process.env.PDF_PYTHON || 'python', ['-c', READ_PDF, path], { encoding: 'utf8' }))
}

test('all people, both marriages, in-laws and isolated people appear exactly once', async ({}, info) => {
  const art = window.getByTestId('whole-art')
  await expect(art.locator('[data-person]')).toHaveCount(8)
  await expect(art.locator('[data-union]')).toHaveCount(3)
  for (const id of ids) await expect(art.locator(`[data-person="${id}"]`)).toHaveCount(1)
  expect((await art.innerText()).includes('whole.')).toBe(false)
  await expect.poll(async () => art.evaluate(el => {
    const svg = el.querySelector('svg')!.getBoundingClientRect()
    const viewport = el.parentElement!.parentElement!.getBoundingClientRect()
    return svg.left >= viewport.left && svg.right <= viewport.right && svg.top >= viewport.top && svg.bottom <= viewport.bottom
  })).toBe(true)
  await capture(info.outputPath('whole-family-tree.png'))
  await pick(window, 'whole-direction', 'LR')
  await expect(window.getByTestId('whole-tree')).toHaveAttribute('data-ready', 'true')
  await expect(art.locator('[data-person]')).toHaveCount(8)
  await window.getByTestId('whole-search').click()
  await window.getByTestId('person-picker-search').fill('Apos Janos')
  await window.getByTestId(`person-picker-person-${ids[5]}`).click()
  await expect(art.locator(`[data-person="${ids[5]}"]`)).toBeVisible()
  await pick(window, 'whole-direction', 'TB')
  await expect(window.getByTestId('whole-tree')).toHaveAttribute('data-ready', 'true')
})

test('exports one 914 mm vector PDF and complete SVG, with opt-in privacy', async ({}, info) => {
  test.setTimeout(90000)
  await window.getByTestId('tree-export').click()
  await window.getByTestId('whole-width').fill('914')
  const pdf = info.outputPath('complete-tree-914mm.pdf')
  await saveTo(pdf)
  await window.getByTestId('whole-export').click()
  await expect.poll(() => existsSync(pdf), { timeout: 30000 }).toBe(true)
  await expect(window.getByTestId('whole-export')).toBeEnabled()
  const audit = auditPdf(pdf)
  expect(audit.pages).toBe(1)
  expect(Math.abs(audit.width - 914 / 25.4 * 72)).toBeLessThan(2)
  for (const name of names) expect(audit.text.replace(/\s+/g, ' ')).toContain(name)
  await pick(window, 'whole-format', 'svg')
  const svg = info.outputPath('complete-tree.svg')
  await saveTo(svg)
  await window.getByTestId('whole-export').click()
  await expect.poll(() => existsSync(svg)).toBe(true)
  const content = readFileSync(svg, 'utf8')
  expect(content).toContain('width="914mm"')
  expect(content.match(/data-person=/g)).toHaveLength(8)
  expect(content).toContain('data:font/')
  await window.keyboard.press('Escape')
  await window.getByTestId('whole-privacy').check()
  const texts = await window.getByTestId('whole-art').locator('svg').textContent()
  for (const name of names.slice(0, 5)) expect(texts).not.toContain(name)
  expect(texts).toContain('Após János')
  await window.getByTestId('whole-privacy').uncheck()
})

test('oversized PDF is blocked while SVG and tiled export remain available', async ({}, info) => {
  await window.getByTestId('tree-export').click()
  await pick(window, 'whole-format', 'pdf')
  await window.getByTestId('whole-width').fill('5000')
  await expect(window.getByTestId('whole-export')).toBeDisabled()
  await pick(window, 'whole-format', 'svg')
  await expect(window.getByTestId('whole-export')).toBeEnabled()
  await pick(window, 'whole-format', 'pdf')
  await pick(window, 'whole-page-mode', 'tiled')
  await pick(window, 'whole-paper', 'A4')
  await expect(window.getByTestId('whole-export')).toBeEnabled()
  const promised = Number((await window.getByTestId('whole-tiles').innerText()).match(/\d+/)![0])
  const pdf = info.outputPath('complete-tree-tiled.pdf')
  await saveTo(pdf)
  await window.getByTestId('whole-export').click()
  await expect.poll(() => existsSync(pdf), { timeout: 30000 }).toBe(true)
  const audit = auditPdf(pdf)
  expect(audit.pages).toBeGreaterThan(1)
  expect(audit.pages).toBe(promised)
  expect(Math.abs(audit.width - 297 / 25.4 * 72)).toBeLessThan(2)
  for (const name of names) expect(audit.text.replace(/\s+/g, ' ')).toContain(name)
  await window.keyboard.press('Escape')
})

test('compact network preserves all families and exports its child arrows', async ({}, info) => {
  await pick(window, 'whole-direction', 'compact')
  await expect(window.getByTestId('whole-tree')).toHaveAttribute('data-ready', 'true')
  await expect(window.getByTestId('whole-art').locator('[data-person]')).toHaveCount(8)
  await expect(window.getByTestId('whole-art').locator('[data-union]')).toHaveCount(3)
  await expect(window.getByTestId('whole-art').locator('[data-child-arrow]')).toHaveCount(3)
  await window.getByTestId('tree-export').click()
  await pick(window, 'whole-page-mode', 'single')
  await window.getByTestId('whole-width').fill('914')
  const pdf = info.outputPath('compact-family-network.pdf')
  await saveTo(pdf)
  await window.getByTestId('whole-export').click()
  await expect.poll(() => existsSync(pdf), { timeout: 30000 }).toBe(true)
  const audit = auditPdf(pdf)
  expect(audit.pages).toBe(1)
  for (const name of names) expect(audit.text.replace(/\s+/g, ' ')).toContain(name)
  await window.keyboard.press('Escape')
  await capture(info.outputPath('compact-family-network.png'))
})

test('a tree far too wide to be seen at once opens at the start person', async () => {
  await window.evaluate(async () => {
    const childIds: string[] = []
    for (let i = 0; i < 150; i++) childIds.push((await window.api.people.create({ surname: 'Széles', givenName: `Gyermek ${i}`, sex: 'M', birthDate: '1800' })).id)
    const father = await window.api.people.create({ surname: 'Széles', givenName: 'Apa', sex: 'M', birthDate: '1770' })
    await window.api.families.create({ husbandId: father.id, childIds })
  })
  await window.reload()
  await window.getByTestId('nav-tree').click()
  await window.getByTestId('tree-view-whole').click()
  await expect(window.getByTestId('whole-tree')).toHaveAttribute('data-ready', 'true')
  const card = window.getByTestId('whole-art').locator(`[data-person="${ids[0]}"]`)
  const [width, height] = await window.evaluate(() => [innerWidth, innerHeight])
  await expect.poll(async () => {
    const box = await card.boundingBox()
    return !!box && box.width > 60 && box.x > 0 && box.y > 0 && box.x + box.width < width && box.y + box.height < height
  }).toBe(true)
})
