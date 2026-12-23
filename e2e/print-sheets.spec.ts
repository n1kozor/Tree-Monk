import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { writeFileSync } from 'fs'
import { launchApp } from './helpers'

let app: ElectronApplication
let window: Page

test.beforeAll(async () => {
  ;({ app, window } = await launchApp())
  expect(await app.evaluate(({ app }) => app.getPath('userData'))).toContain('treemonk-e2e-')
  await window.evaluate(async () => {
    localStorage.setItem('tm_fs_arrived_notice', '1')
    const api = window.api
    await api.supportInvite.markSeen()
    const husband = await api.people.create({ givenName: 'Mihaly', surname: 'Layout', sex: 'M', birthDate: '1878-12-03', birthPlace: 'Doboz, Békés, Magyarország', notes: 'Printable note. '.repeat(400) })
    const wife = await api.people.create({ givenName: 'Sara', surname: 'Layout', sex: 'F', birthDate: '1883-01-24' })
    const children: string[] = []
    for (let i = 1; i <= 32; i++) {
      const child = await api.people.create({ givenName: `Child${String(i).padStart(2, '0')}`, surname: 'Layout', birthDate: `${1900 + i}-09-20`, birthPlace: 'Doboz, Békés, Magyarország', deathPlace: i === 1 ? 'LongPlace'.repeat(30) : 'Budapest, Magyarország' })
      children.push(child.id)
    }
    await api.families.create({ husbandId: husband.id, wifeId: wife.id, marriageDate: '1900-12-29', marriagePlace: 'Doboz, Békés, Magyarország', childIds: children })
    const other = await api.people.create({ givenName: 'SecondUnion', surname: 'Layout', sex: 'F' })
    await api.families.create({ husbandId: husband.id, wifeId: other.id, marriageDate: '1940-01-01' })
  })
  await window.reload()
  await window.getByTestId('nav-families').click()
})

test.afterAll(async () => { await app?.close() })

test.beforeEach(async () => {
  await window.getByTestId('nav-families').click()
  await window.getByTestId('family-card').filter({ hasText: 'Mihaly' }).first().click()
})

test('family sheets escape the detail panel and print all pages without clipping', async ({}, testInfo) => {
  await window.getByTestId('family-detail').getByRole('button', { name: /Family sheet|Családlap/i }).click()
  const sheet = window.locator('.print-area')
  await expect(sheet).toBeVisible()
  const bounds = await sheet.boundingBox()
  expect(bounds!.width).toBeGreaterThan(700)
  const viewport = await window.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width)
  await window.screenshot({ path: testInfo.outputPath('family-preview.png') })

  // The bottom of a long sheet is reachable and the close button stays visible.
  await sheet.getByText('SecondUnion', { exact: false }).scrollIntoViewIfNeeded()
  await expect(sheet.getByRole('button', { name: /Close|Bezárás/i })).toBeInViewport()

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.isVisible())!.setContentSize(1024, 680))
  await expect(sheet.getByRole('button', { name: /Close|Bezárás/i })).toBeInViewport()
  expect(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await window.screenshot({ path: testInfo.outputPath('family-small-window.png') })

  await window.emulateMedia({ media: 'print' })
  const printLayout = await sheet.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    return { x: rect.x, y: rect.y, overflow: getComputedStyle(el).overflow, rootDisplay: getComputedStyle(document.getElementById('root')!).display }
  })
  expect(printLayout).toEqual({ x: 0, y: 0, overflow: 'visible', rootDisplay: 'none' })
  await window.emulateMedia({ media: null })
  const pdf = await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find(w => w.isVisible())!
    return (await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true })).toString('base64')
  })
  writeFileSync(testInfo.outputPath('family.pdf'), Buffer.from(pdf, 'base64'))
  await window.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
  await expect(window.getByTestId('family-detail')).toBeVisible()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.isVisible())!.setContentSize(1440, 900))
})

test('person sheets stay scrollable and printable from the person panel', async ({}, testInfo) => {
  await window.getByTestId('family-detail').getByRole('button').filter({ hasText: 'Mihaly' }).first().click()
  const panel = window.getByTestId('person-panel')
  await expect(panel).toBeVisible()
  await panel.getByRole('button', { name: /^(More actions|További műveletek)$/i }).click()
  await window.getByRole('menuitem', { name: /Person sheet|Személylap/i }).click()
  const sheet = window.locator('.print-area')
  await expect(sheet).toBeVisible()
  expect((await sheet.boundingBox())!.width).toBeGreaterThan(700)
  await window.screenshot({ path: testInfo.outputPath('person-preview.png') })
  const pdf = await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find(w => w.isVisible())!
    return (await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true })).toString('base64')
  })
  writeFileSync(testInfo.outputPath('person.pdf'), Buffer.from(pdf, 'base64'))
  await sheet.locator('footer').scrollIntoViewIfNeeded()
  await expect(sheet.getByRole('button', { name: /Close|Bezárás/i })).toBeInViewport()
  await sheet.getByRole('button', { name: /Close|Bezárás/i }).click()
  await expect(sheet).toHaveCount(0)
})
