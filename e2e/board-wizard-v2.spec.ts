import { test, expect, type ElectronApplication, type Page, type TestInfo } from '@playwright/test'
import { writeFileSync } from 'fs'
import { launchApp } from './helpers'

let app: ElectronApplication
let window: Page
let fixture: { known: string; unknown: string; ambiguous: string; family: string; otherFamily: string; log: string; board: string }
const dialog = () => window.getByTestId('board-wizard-dialog')
const state = () => window.evaluate(id => window.api.board.get(id), fixture.board)

test.beforeAll(async () => {
  test.setTimeout(90_000)
  ;({ app, window } = await launchApp())
  expect(await app.evaluate(({ app }) => app.getPath('userData'))).toContain('treemonk-e2e-')
  await app.evaluate(({ BrowserWindow }) => {
    for (const win of BrowserWindow.getAllWindows()) { win.webContents.setBackgroundThrottling(false); win.hide() }
  })
  fixture = await window.evaluate(async () => {
    localStorage.setItem('tm_fs_arrived_notice', '1')
    localStorage.setItem('treemonk.lang', 'hu')
    await window.api.supportInvite.markSeen()
    const father = await window.api.people.create({ surname: 'Nyomozó', givenName: 'Mihály', sex: 'M', birthDate: '1845', birthPlace: 'Szeged' })
    const mother = await window.api.people.create({ surname: 'Árvíztűrő', givenName: 'Mária', sex: 'F', birthDate: '1851' })
    const otherFather = await window.api.people.create({ surname: 'Másik', givenName: 'János', sex: 'M' })
    const known = await window.api.people.create({ surname: 'Nyomozó', givenName: 'Anna', sex: 'F', birthDate: '1873-03-20', birthPlace: 'Szeged', birthNote: 'HosszúÁrvíztűrőTükörfúrógépHelynév'.repeat(12) })
    const unknown = await window.api.people.create({ surname: 'Ismeretlen', givenName: 'Éva', sex: 'F', birthPlace: 'Békés' })
    const ambiguous = await window.api.people.create({ surname: 'Többcsaládos', givenName: 'Béla', sex: 'M' })
    const family = await window.api.families.create({ husbandId: father.id, wifeId: mother.id, childIds: [known.id, ambiguous.id], marriageDate: '1870', marriagePlace: 'Szeged' })
    const otherFamily = await window.api.families.create({ husbandId: otherFather.id, wifeId: mother.id, childIds: [ambiguous.id] })
    await window.api.families.create({ wifeId: mother.id, childIds: [unknown.id] })
    const log = await window.api.research.createLog({ personId: known.id, title: 'Az 1872-es kötet ellenőrzése', result: 'negative', date: '2026-01-03', repository: 'Helyi levéltár', sourceDesc: 'Születési anyakönyv', detail: 'A bejegyzés nem szerepel ebben a kötetben.' })
    await window.api.research.addCitation(known.id, { sourceTitle: 'Szegedi születési anyakönyv', sourceAuthor: 'Plébánia', eventTag: 'BIRT', page: '42', sourceText: 'Anna születési bejegyzése; az apa neve Mihály.' })
    await window.api.settings.setDefaultRoot(known.id)
    const board = (await window.api.boards.list())[0].id
    localStorage.setItem('treemonk.currentBoard', board)
    await window.api.board.saveNode({ id: 'existing-e2e-note', boardId: board, kind: 'note', refId: null, label: 'Korábbi feljegyzés', content: 'Ennek meg kell maradnia.', posX: 0, posY: 0, width: 260, height: 160, data: { width: 260, height: 160 } })
    return { known: known.id, unknown: unknown.id, ambiguous: ambiguous.id, family: family.id, otherFamily: otherFamily.id, log: log.id, board }
  })
  await app.evaluate(({ ipcMain }) => {
    const main = ipcMain as typeof ipcMain & { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> }
    const faults: Record<string, number> = {}
    ;(globalThis as typeof globalThis & { wizardFaults?: Record<string, number> }).wizardFaults = faults
    for (const channel of ['documents:listForPerson', 'board:saveNode', 'board:saveEdge']) {
      const original = main._invokeHandlers.get(channel)
      if (!original) throw new Error(`Missing test IPC handler: ${channel}`)
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, (...args) => {
        if (faults[channel] > 0) { faults[channel]--; throw new Error('Intentional isolated wizard test failure') }
        return original(...args)
      })
    }
  })
  await window.reload()
  await window.getByTestId('nav-board').click()
})

test.afterAll(async () => { await app?.close() })
test.afterEach(async () => {
  await app.evaluate(() => {
    const faults = (globalThis as typeof globalThis & { wizardFaults?: Record<string, number> }).wizardFaults!
    for (const key of Object.keys(faults)) faults[key] = 0
  })
  if (await dialog().count()) await window.keyboard.press('Escape')
})

async function failNext(channel: string) {
  await app.evaluate((_, channel) => { (globalThis as typeof globalThis & { wizardFaults: Record<string, number> }).wizardFaults[channel] = 1 }, channel)
}
async function open(personId: string) {
  await window.getByTestId('board-wizard').click()
  await expect(dialog()).toHaveAttribute('data-stage', '1')
  await window.getByTestId(`board-wizard-person-${personId}`).click()
}
async function preview() {
  await window.getByTestId('board-wizard-preview').click()
  await expect(dialog()).toHaveAttribute('data-stage', '2')
  await expect(dialog()).toHaveAttribute('data-ready', 'true')
}
async function capture(info: TestInfo, name: string) {
  const png = await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find(win => !win.isDestroyed())!
    return (await win.webContents.capturePage()).toPNG().toString('base64')
  })
  writeFileSync(info.outputPath(name), Buffer.from(png, 'base64'))
}
async function create() {
  await window.getByTestId('board-wizard-create').click()
  await expect(dialog()).toHaveCount(0)
}

test('known relationships preview without writes, retain selections, and persist research progress', async ({}, info) => {
  const before = await state()
  await open(fixture.known)
  await expect(window.getByTestId('board-wizard-goal-self')).toHaveAttribute('aria-pressed', 'true')
  await capture(info, 'wizard-setup.png')
  await window.getByTestId('board-wizard-goal-father').click()
  await preview()
  await expect(window.getByTestId('board-wizard-category-sources')).toBeVisible()
  await window.getByTestId('board-wizard-category-research').getByRole('button').click()
  const excluded = window.getByTestId(`board-wizard-clue-research:${fixture.log}`)
  await excluded.uncheck()
  const question = 'Melyik bejegyzés igazolja Nyomozó Anna apját?'
  await window.getByTestId('board-wizard-question').fill(question)
  expect(await state()).toEqual(before)
  await window.getByTestId('board-wizard-back').click()
  await preview()
  await expect(excluded).not.toBeChecked()
  await expect(window.getByTestId('board-wizard-question')).toHaveValue(question)
  await capture(info, 'wizard-selected-plan.png')
  await create()

  const after = await state()
  const fresh = after.nodes.filter(node => !before.nodes.some(old => old.id === node.id))
  const zone = fresh.find(node => node.kind === 'zone')!
  expect(zone.label).toContain('Anna')
  expect(fresh.some(node => node.kind === 'mystery')).toBe(false)
  expect(fresh.find(node => node.data.investigationCategory === 'question')?.label).toBe(question)
  expect(fresh.some(node => node.data.investigationClueId === `research:${fixture.log}`)).toBe(false)
  expect(fresh.filter(node => node.id !== zone.id).every(node => node.data.parentZoneId === zone.id)).toBe(true)
  expect(after.nodes.find(node => node.id === 'existing-e2e-note')).toEqual(before.nodes.find(node => node.id === 'existing-e2e-note'))
  const action = fresh.find(node => node.data.researchAction)!
  const node = window.locator(`.react-flow__node[data-id="${action.id}"]`)
  await expect(node.getByTestId('board-research-action')).toBeVisible()
  await expect(window.getByTestId('board-person-context').first()).not.toBeEmpty()
  await expect(window.getByTestId('board-note-label').filter({ hasText: question })).toBeVisible()
  await capture(info, 'wizard-created-fit.png')
  await node.getByTestId('board-research-action').check()
  await expect.poll(async () => (await state()).nodes.find(item => item.id === action.id)?.data.actionDone).toBe(true)
  await window.reload()
  await window.getByTestId('nav-board').click()
  await expect(node.getByTestId('board-research-action')).toBeChecked()
  await expect(window.locator(`.react-flow__node[data-id="${zone.id}"]`).getByTestId('board-action-progress')).toContainText('1 /')
  const rects = await window.evaluate(ids => Array.from(document.querySelectorAll<HTMLElement>('.react-flow__node'))
    .filter(element => ids.includes(element.dataset.id ?? ''))
    .map(element => { const r = element.getBoundingClientRect(); return { id: element.dataset.id, x: r.x, y: r.y, right: r.right, bottom: r.bottom } }), fresh.filter(item => item.id !== zone.id).map(item => item.id))
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j]
    expect(a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y, `Cards overlap: ${a.id}, ${b.id}`).toBe(false)
  }
  await failNext('board:saveNode')
  await node.getByTestId('board-research-action').click()
  await expect(window.getByText('A kutatási lépés állapotát nem sikerült menteni.', { exact: true })).toBeVisible()
  await expect(node.getByTestId('board-research-action')).toBeChecked()
  expect((await state()).nodes.find(item => item.id === action.id)?.data.actionDone).toBe(true)
  await capture(info, 'wizard-created-board.png')
  const viewport = window.locator('.react-flow__viewport')
  const previousTransform = await viewport.getAttribute('style')
  await window.locator('.react-flow__controls-zoomin').click()
  await window.locator('.react-flow__controls-zoomin').click()
  await expect.poll(() => viewport.getAttribute('style')).not.toBe(previousTransform)
  await capture(info, 'wizard-created-board-detail.png')
})

test('a missing parent creates a described mystery with a neutral subject connection', async ({}, info) => {
  const before = await state()
  await open(fixture.unknown)
  await expect(window.getByTestId('board-wizard-goal-father')).toHaveAttribute('aria-pressed', 'true')
  await preview()
  await create()
  const after = await state()
  const fresh = after.nodes.filter(node => !before.nodes.some(old => old.id === node.id))
  const mystery = fresh.find(node => node.kind === 'mystery')!
  const anchor = fresh.find(node => node.data.investigationCategory === 'anchor')!
  expect(mystery).toBeTruthy()
  expect(mystery.content).toBeTruthy()
  const edge = after.edges.find(edge => edge.source === mystery.id && edge.target === anchor.id)!
  expect(edge.data.certainty).toBe('theory')
  expect(edge.label).toBeTruthy()
  await expect(window.locator(`.react-flow__node[data-id="${mystery.id}"]`).getByTestId('board-mystery-description')).toHaveText(mystery.content!)
  await capture(info, 'wizard-missing-parent-board.png')
})

test('evidence retry and failed board save preserve the editable plan and leave no partial nodes', async () => {
  const before = await state()
  await open(fixture.known)
  await failNext('documents:listForPerson')
  await window.getByTestId('board-wizard-preview').click()
  await expect(window.getByTestId('board-wizard-retry')).toBeVisible()
  await expect(window.getByTestId('board-wizard-create')).toBeDisabled()
  expect(await state()).toEqual(before)
  await window.getByTestId('board-wizard-retry').click()
  await expect(dialog()).toHaveAttribute('data-ready', 'true')
  const question = 'A javítás után is megmaradó kutatási kérdés'
  await window.getByTestId('board-wizard-question').fill(question)
  await failNext('board:saveEdge')
  await window.getByTestId('board-wizard-create').click()
  await expect(dialog().getByRole('alert')).toBeVisible()
  await expect(window.getByTestId('board-wizard-create')).toBeEnabled()
  await expect(window.getByTestId('board-wizard-question')).toHaveValue(question)
  expect(await state()).toEqual(before)
  await create()
  expect((await state()).nodes.some(node => node.label === question)).toBe(true)
})

test('a narrow wizard requires a family choice and keeps both review controls on screen', async ({}, info) => {
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1024, 680) })
  await open(fixture.ambiguous)
  await window.getByTestId('board-wizard-goal-father').click()
  await expect(window.getByTestId('board-wizard-family')).toBeVisible()
  await expect(window.getByTestId('board-wizard-preview')).toBeDisabled()
  await window.getByTestId('board-wizard-search').fill('zzzznincstalalat')
  await expect(window.getByTestId('board-wizard-no-results')).toBeVisible()
  await window.getByTestId('board-wizard-search').fill('Tobbcsalados')
  await expect(window.getByTestId(`board-wizard-person-${fixture.ambiguous}`)).toBeVisible()
  await window.getByTestId('board-wizard-family').selectOption(fixture.otherFamily)
  await preview()
  const bounds = await dialog().evaluate(element => ({ rect: element.getBoundingClientRect().toJSON(), width: innerWidth, height: innerHeight, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }))
  expect(bounds.rect.left).toBeGreaterThanOrEqual(0)
  expect(bounds.rect.top).toBeGreaterThanOrEqual(0)
  expect(bounds.rect.right).toBeLessThanOrEqual(bounds.width)
  expect(bounds.rect.bottom).toBeLessThanOrEqual(bounds.height)
  expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.clientWidth + 1)
  for (const id of ['board-wizard-back', 'board-wizard-create']) {
    const button = await window.getByTestId(id).boundingBox()
    expect(button!.y + button!.height).toBeLessThanOrEqual(bounds.height)
  }
  await capture(info, 'wizard-narrow-review.png')
})
