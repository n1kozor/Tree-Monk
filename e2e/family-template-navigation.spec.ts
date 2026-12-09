import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import { launchApp } from './helpers'

let app: ElectronApplication
let window: Page
type Point = { x: number; y: number }

test.beforeAll(async () => {
  ;({ app, window } = await launchApp())
  expect(await app.evaluate(({ app }) => app.getPath('userData'))).toContain('treemonk-e2e-')
  await app.evaluate(({ BrowserWindow }) => { for (const window of BrowserWindow.getAllWindows()) { window.webContents.setBackgroundThrottling(false); window.hide() } })
  await window.evaluate(async () => {
    localStorage.setItem('tm_fs_arrived_notice', '1')
    localStorage.setItem('treemonk.lang', 'hu')
    await window.api.supportInvite.markSeen()
    const root = await window.api.people.create({ givenName: 'Próba', surname: 'Előnézet', birthDate: '1970' })
    await window.api.settings.setDefaultRoot(root.id)
  })
  await window.reload()
  await app.evaluate(({ BrowserWindow }) => { for (const window of BrowserWindow.getAllWindows()) window.hide() })
  await window.getByTestId('nav-templates').click()
})
test.afterAll(async () => { await app?.close() })

const preview = () => window.getByTestId('template-preview')
const viewport = () => window.getByTestId('template-viewport')
async function zoom() { return Number((await window.getByTestId('template-zoom-fit').innerText()).match(/[\d.]+/)?.[0]) }
async function viewportPoint(x = 0.5, y = 0.5): Promise<Point> {
  const bounds = (await viewport().boundingBox())!
  return { x: bounds.x + bounds.width * x, y: bounds.y + bounds.height * y }
}
async function svgPoint(point: Point): Promise<Point> {
  return preview().evaluate((element, point) => {
    const svg = element.querySelector('svg')!
    const result = new DOMPoint(point.x, point.y).matrixTransform(svg.getScreenCTM()!.inverse())
    return { x: result.x, y: result.y }
  }, point)
}
async function assertAnchor(point: Point, before: Point) {
  const distance = await preview().evaluate((element, before) => {
    const svg = element.querySelector('svg')!
    const screen = new DOMPoint(before.paper.x, before.paper.y).matrixTransform(svg.getScreenCTM()!)
    return Math.hypot(screen.x - before.pointer.x, screen.y - before.pointer.y)
  }, { paper: before, pointer: point })
  expect(distance, 'the same paper point stays under the cursor').toBeLessThan(2)
}
async function assertFitted() {
  await expect(window.getByTestId('template-zoom-fit')).toHaveText('100%')
  await expect.poll(async () => {
    const [frame, page] = await Promise.all([viewport().boundingBox(), preview().boundingBox()])
    if (!frame || !page) return false
    return Math.abs(page.x + page.width / 2 - frame.x - frame.width / 2) < 2 &&
      Math.abs(page.y + page.height / 2 - frame.y - frame.height / 2) < 2 &&
      page.width <= frame.width + 1 && page.height <= frame.height + 1
  }).toBe(true)
}
async function enlarge() {
  for (let i = 0; i < 20 && await zoom() < 250; i++) await window.getByTestId('template-zoom-in').click()
  expect(await zoom()).toBeGreaterThanOrEqual(250)
}
async function dragInside() {
  const start = await viewportPoint()
  await window.mouse.move(start.x, start.y)
  await window.mouse.down()
  await window.mouse.move(start.x - 70, start.y + 45, { steps: 6 })
  await window.mouse.up()
}

test.beforeEach(async () => {
  await window.getByTestId('template-fan').click()
  await window.getByTestId('template-generations').selectOption('5')
  await window.getByTestId('template-paper').selectOption('A3')
  await expect(preview()).toHaveAttribute('data-ready', 'true')
  await window.getByTestId('template-zoom-fit').click()
  await assertFitted()
})

test('rapid wheel input keeps the artwork DOM and commits only frame-batched transforms', async () => {
  await window.getByTestId('template-cyanotype').click()
  await window.getByTestId('template-generations').selectOption('8')
  await window.getByTestId('template-show-unknown').check()
  await expect(preview()).toHaveAttribute('data-ready', 'true')
  await expect(preview().locator('[data-slot]')).toHaveCount(255)
  const result = await viewport().evaluate(async viewport => {
    const sheet = viewport.querySelector<HTMLElement>('[data-testid="template-preview"]')!
    const svg = sheet.querySelector('svg')!
    const before = { left: sheet.style.left, top: sheet.style.top, width: sheet.style.width, height: sheet.style.height, transform: sheet.style.transform }
    let replacements = 0, styleChanges = 0
    const observer = new MutationObserver(records => records.forEach(record => {
      if (record.type === 'childList') replacements++
      if (record.target === sheet && record.attributeName === 'style') styleChanges++
    }))
    observer.observe(sheet, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] })
    const bounds = viewport.getBoundingClientRect()
    for (let i = 0; i < 80; i++) viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -2, clientX: bounds.x + bounds.width / 2, clientY: bounds.y + bounds.height / 2, cancelable: true }))
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    observer.disconnect()
    return { replacements, styleChanges, sameSvg: svg === sheet.querySelector('svg'), transformed: before.transform !== sheet.style.transform,
      unchangedLayout: before.left === sheet.style.left && before.top === sheet.style.top && before.width === sheet.style.width && before.height === sheet.style.height }
  })
  expect(result).toMatchObject({ replacements: 0, sameSvg: true, transformed: true, unchangedLayout: true })
  expect(result.styleChanges).toBeLessThanOrEqual(3)
})

test('oak offers only four and five generations while radial templates keep eight', async () => {
  await window.getByTestId('template-oak').click()
  expect(await window.getByTestId('template-generations').locator('option').evaluateAll(options => options.map(option => (option as HTMLOptionElement).value))).toEqual(['4', '5'])
  await window.getByTestId('template-generations').selectOption('5')
  await expect(preview()).toHaveAttribute('data-ready', 'true')
  await window.getByTestId('template-cyanotype').click()
  expect(await window.getByTestId('template-generations').locator('option').evaluateAll(options => options.map(option => (option as HTMLOptionElement).value))).toContain('8')
})

test('wheel zoom preserves the paper point under the cursor and does not change browser zoom', async () => {
  await enlarge()
  const pointer = await viewportPoint(0.61, 0.43)
  const before = await svgPoint(pointer)
  const oldZoom = await zoom()
  await window.mouse.move(pointer.x, pointer.y)
  await window.mouse.wheel(0, -180)
  await expect.poll(zoom).toBeGreaterThan(oldZoom)
  await assertAnchor(pointer, before)

  const browserZoom = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor())
  const beforeControl = await svgPoint(pointer)
  const oldControlZoom = await zoom()
  await window.keyboard.down('Control')
  try { await window.mouse.wheel(0, -120) } finally { await window.keyboard.up('Control') }
  await expect.poll(zoom).toBeGreaterThan(oldControlZoom)
  await assertAnchor(pointer, beforeControl)
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor())).toBe(browserZoom)
})

test('Ctrl+wheel is contained while the preview is waiting for its typeface', async () => {
  await window.evaluate(() => {
    const state = window as Window & { templateFontDelay?: { waiting: number; restore: () => void } }
    const original = FontFace.prototype.load
    const pending: (() => void)[] = []
    state.templateFontDelay = {
      waiting: 0,
      restore: () => { FontFace.prototype.load = original; pending.splice(0).forEach(release => release()) }
    }
    FontFace.prototype.load = function (this: FontFace) {
      return original.call(this).then(face => new Promise<FontFace>(resolve => {
        state.templateFontDelay!.waiting++
        pending.push(() => resolve(face))
      }))
    }
  })
  try {
    await window.getByTestId('template-font').selectOption('eb-garamond')
    await expect(preview()).toHaveAttribute('data-ready', 'false')
    await expect.poll(() => window.evaluate(() => (window as Window & { templateFontDelay?: { waiting: number } }).templateFontDelay?.waiting ?? 0)).toBeGreaterThan(0)
    await viewport().evaluate(element => {
      const state = window as Window & { templateWheelPrevented?: boolean }
      state.templateWheelPrevented = undefined
      element.addEventListener('wheel', event => { state.templateWheelPrevented = event.defaultPrevented }, { once: true })
    })
    const browserZoom = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor())
    const point = await viewportPoint()
    await window.mouse.move(point.x, point.y)
    await window.keyboard.down('Control')
    try { await window.mouse.wheel(0, -180) } finally { await window.keyboard.up('Control') }
    await expect.poll(() => window.evaluate(() => (window as Window & { templateWheelPrevented?: boolean }).templateWheelPrevented)).toBe(true)
    await expect(window.getByTestId('template-zoom-fit')).toHaveText('100%')
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor())).toBe(browserZoom)
  } finally {
    await window.evaluate(() => (window as Window & { templateFontDelay?: { restore: () => void } }).templateFontDelay?.restore())
  }
  await expect(preview()).toHaveAttribute('data-ready', 'true')
})

test('wheel limits remain 100–800 percent and toolbar zoom preserves the viewport center', async () => {
  await enlarge()
  await dragInside()
  const center = await viewportPoint()
  const original = await svgPoint(center)
  const before = await zoom()
  await window.getByTestId('template-zoom-in').click()
  await expect.poll(zoom).toBeGreaterThan(before)
  await assertAnchor(center, original)
  await window.getByTestId('template-zoom-out').click()
  await expect.poll(zoom).toBe(before)
  await assertAnchor(center, original)

  await window.mouse.move(center.x, center.y)
  for (let i = 0; i < 40 && await zoom() < 800; i++) {
    const previous = await zoom()
    await window.mouse.wheel(0, -1000)
    await expect.poll(zoom).toBeGreaterThan(previous)
    expect(await zoom()).toBeLessThanOrEqual(800)
  }
  expect(await zoom()).toBe(800)
  await window.mouse.wheel(0, -1000)
  await expect(window.getByTestId('template-zoom-fit')).toHaveText('800%')
  for (let i = 0; i < 40 && await zoom() > 100; i++) {
    const previous = await zoom()
    await window.mouse.wheel(0, 1000)
    await expect.poll(zoom).toBeLessThan(previous)
    expect(await zoom()).toBeGreaterThanOrEqual(100)
  }
  await expect(window.getByTestId('template-zoom-fit')).toHaveText('100%')
})

test('dragging continues outside the viewport, releases cleanly, and reset recenters the sheet', async ({}, info) => {
  await enlarge()
  const start = await viewportPoint()
  const frame = (await viewport().boundingBox())!
  const before = (await preview().boundingBox())!
  await window.mouse.move(start.x, start.y)
  await window.mouse.down()
  await window.mouse.move(frame.x - 35, start.y + 55, { steps: 12 })
  const dragged = (await preview().boundingBox())!
  expect(dragged.x).toBeLessThan(before.x - 25)
  expect(dragged.y).toBeGreaterThan(before.y + 20)
  await window.mouse.up()
  await window.mouse.move(start.x + 80, start.y - 60, { steps: 5 })
  const released = (await preview().boundingBox())!
  expect(Math.abs(released.x - dragged.x)).toBeLessThan(1)
  expect(Math.abs(released.y - dragged.y)).toBeLessThan(1)
  await window.screenshot({ path: info.outputPath('preview-panned.png') })
  await window.mouse.dblclick(start.x, start.y)
  await assertFitted()
  await enlarge()
  await dragInside()
  await window.getByTestId('template-zoom-fit').click()
  await assertFitted()
  await window.screenshot({ path: info.outputPath('preview-fitted.png') })
})

test('template, paper and generation changes refit while the settings sidebar scrolls independently', async () => {
  await enlarge()
  await dragInside()
  await window.getByTestId('template-botanical').click()
  await expect(preview()).toHaveAttribute('data-ready', 'true')
  await assertFitted()
  await enlarge()
  await dragInside()
  await window.getByTestId('template-paper').selectOption('A4')
  await assertFitted()
  await enlarge()
  await dragInside()
  await window.getByTestId('template-generations').selectOption('8')
  await assertFitted()

  const sidebar = window.getByTestId('family-templates').locator('aside')
  const bounds = (await sidebar.boundingBox())!
  await window.mouse.move(bounds.x + bounds.width - 10, bounds.y + bounds.height / 2)
  await window.mouse.wheel(0, -10000)
  await expect.poll(() => sidebar.evaluate(element => element.scrollTop)).toBe(0)
  const pageBefore = (await preview().boundingBox())!
  await window.mouse.wheel(0, 480)
  await expect.poll(() => sidebar.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
  await expect(window.getByTestId('template-zoom-fit')).toHaveText('100%')
  const pageAfter = (await preview().boundingBox())!
  expect(Math.abs(pageAfter.x - pageBefore.x)).toBeLessThan(1)
  expect(Math.abs(pageAfter.y - pageBefore.y)).toBeLessThan(1)
})

test('preview navigation never changes PDF, PNG or print document payloads', async () => {
  await app.evaluate(({ ipcMain }) => {
    const state = globalThis as typeof globalThis & { navigationExports?: Record<string, unknown[][]> }
    state.navigationExports = {}
    for (const channel of ['templates:exportPdf', 'templates:exportPng', 'templates:print']) {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, (_event, ...args) => {
        ;(state.navigationExports![channel] ??= []).push(args)
        return null
      })
    }
  })
  const outputs = [['template-save', 'templates:exportPdf'], ['template-save-png', 'templates:exportPng'], ['template-print', 'templates:print']]
  for (const round of [1, 2]) {
    if (round === 2) { await enlarge(); await dragInside() }
    for (const [testId, channel] of outputs) {
      await window.getByTestId(testId).click()
      await expect.poll(() => app.evaluate((_electron, channel) => (globalThis as typeof globalThis & { navigationExports?: Record<string, unknown[][]> }).navigationExports?.[channel]?.length, channel)).toBe(round)
      await expect(window.getByTestId(testId)).toBeEnabled()
    }
  }
  const results = await app.evaluate(() => Object.entries((globalThis as typeof globalThis & { navigationExports: Record<string, unknown[][]> }).navigationExports).map(([channel, calls]) => ({
    channel, count: calls.length, unchanged: JSON.stringify(calls[0]) === JSON.stringify(calls[1]), htmlLength: String(calls[0][0]).length
  })))
  expect(results).toHaveLength(3)
  for (const result of results) {
    expect(result.count, result.channel).toBe(2)
    expect(result.unchanged, result.channel).toBe(true)
    expect(result.htmlLength, result.channel).toBeGreaterThan(1000)
  }
})
