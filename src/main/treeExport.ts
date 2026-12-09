import { BrowserWindow, dialog } from 'electron'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { resolveAppLanguage } from '@shared/languages'
import { plotterSize } from '@shared/treeExportSize'
import { AppSettings } from './db/repo'
import type {
  AppLanguage,
  ExportPaper,
  TreeExportPayload,
  TreeExportPiece,
  TreeExportResult
} from '@shared/types'

const FONT = "'Inter','Helvetica Neue',Arial,sans-serif"

const TEMPLATE_SAVE_TITLES: Record<AppLanguage, string> = {
  hu: 'Családfa mentése {{format}}-be',
  en: 'Save family tree as {{format}}',
  de: 'Stammbaum als {{format}} speichern',
  fr: 'Enregistrer l’arbre généalogique en {{format}}',
  it: 'Salva l’albero genealogico in {{format}}',
  es: 'Guardar el árbol genealógico como {{format}}',
  ru: 'Сохранить родословную в {{format}}',
  pl: 'Zapisz drzewo genealogiczne jako {{format}}',
  pt: 'Salvar árvore genealógica em {{format}}'
}

/** Use the current application language, rather than the operating system's. */
export function templateExportDialogTitle(format: 'pdf' | 'png'): string {
  const language = resolveAppLanguage(AppSettings.get('app_language') ?? 'en')
  return TEMPLATE_SAVE_TITLES[language].replace('{{format}}', format.toUpperCase())
}

/** ISO paper sizes, portrait, in millimetres. */
const PAPER_MM: Record<ExportPaper, [number, number]> = {
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  A1: [594, 841],
  A0: [841, 1189]
}

// CSS reference pixel: 96px = 1in = 25.4mm. The renderer lays the tree out in
// these units, so the whole pipeline is resolution-independent.
const PX_PER_MM = 96 / 25.4
const mmToPx = (mm: number): number => mm * PX_PER_MM
const pxToMm = (px: number): number => px / PX_PER_MM
// Chromium clamps a single PDF page well under 200 inches; stay safely below so
// a down-scaled giant page never spills onto a second sheet.
const MAX_PAGE_MM = 4800

const SVG_NS = 'http://www.w3.org/2000/svg'

/** All pieces concatenated (whole-canvas SVG / single page). */
function allPieces(p: TreeExportPayload): string {
  return p.pieces.map((pc) => pc.svg).join('')
}

/** Pieces whose bounding box intersects the [ox,oy] × (w,h) tile rectangle. */
function piecesIn(
  pieces: TreeExportPiece[],
  ox: number,
  oy: number,
  w: number,
  h: number
): string {
  let out = ''
  for (const pc of pieces) {
    if (pc.x < ox + w && pc.x + pc.w > ox && pc.y < oy + h && pc.y + pc.h > oy) out += pc.svg
  }
  return out
}

/** A standalone, self-contained vector file — what the .svg export writes. */
function masterSvg(p: TreeExportPayload): string {
  const physical = p.pageWidthMm === undefined ? null : plotterSize(p.width, p.height, p.pageWidthMm, 'svg')
  return (
    `<svg xmlns="${SVG_NS}" width="${physical ? physical.width + 'mm' : p.width}" height="${physical ? physical.height + 'mm' : p.height}" ` +
    `viewBox="0 0 ${p.width} ${p.height}">` +
    `<rect x="0" y="0" width="${p.width}" height="${p.height}" fill="${p.background}"/>` +
    `<defs>${p.defs}</defs><g font-family="${FONT}">${allPieces(p)}</g></svg>`
  )
}

/** One giant page sized exactly to the content (down-scaled only if it would
 *  exceed Chromium's page limit). */
function singlePageHtml(p: TreeExportPayload): { html: string; pages: number } {
  const physical = p.pageWidthMm === undefined ? null : plotterSize(p.width, p.height, p.pageWidthMm, 'pdf')
  let wmm = physical?.width ?? pxToMm(p.width)
  let hmm = physical?.height ?? pxToMm(p.height)
  const maxDim = Math.max(wmm, hmm)
  if (maxDim > MAX_PAGE_MM) {
    const s = MAX_PAGE_MM / maxDim
    wmm *= s
    hmm *= s
  }
  // Draw the SVG a hair smaller than the sheet so sub-pixel rounding never
  // spills a near-blank second page.
  const svgW = wmm - 1
  const svgH = hmm - 1
  const html =
    `<!doctype html><html><head><meta charset="utf-8"><style>` +
    `@page{size:${wmm}mm ${hmm}mm;margin:0}html,body{margin:0;padding:0}svg{display:block}` +
    `</style></head><body>` +
    `<svg xmlns="${SVG_NS}" width="${svgW}mm" height="${svgH}mm" ` +
    `viewBox="0 0 ${p.width} ${p.height}" preserveAspectRatio="xMidYMid meet">` +
    `<rect x="0" y="0" width="${p.width}" height="${p.height}" fill="${p.background}"/>` +
    `<defs>${p.defs}</defs><g font-family="${FONT}">${allPieces(p)}</g></svg></body></html>`
  return { html, pages: 1 }
}

/** Crop marks + a "row·col" label for one tile, in millimetre overlay space. */
function tileMarks(p: TreeExportPayload, r: number, c: number, rows: number, cols: number): string {
  if (!p.cropMarks) return ''
  const L = 5 // mark arm length, mm
  const corner = (pos: string): string =>
    `<div class="cm cm-${pos}" style="--l:${L}mm"></div>`
  return (
    corner('tl') +
    corner('tr') +
    corner('bl') +
    corner('br') +
    `<div class="lbl">${r + 1}·${c + 1} / ${rows}×${cols}</div>`
  )
}

/** Many same-sized sheets that together reconstruct the whole tree. */
function tiledHtml(p: TreeExportPayload): { html: string; pages: number } {
  let [pwmm, phmm] = PAPER_MM[p.paper]
  if (p.orientation === 'landscape') [pwmm, phmm] = [phmm, pwmm]
  const tileW = mmToPx(pwmm)
  const tileH = mmToPx(phmm)
  const ov = mmToPx(Math.max(0, p.overlapMm))
  const strideX = Math.max(1, tileW - ov)
  const strideY = Math.max(1, tileH - ov)
  const cols = Math.max(1, Math.ceil((p.width - tileW) / strideX) + 1)
  const rows = Math.max(1, Math.ceil((p.height - tileH) / strideY) + 1)

  let pagesHtml = ''
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ox = c * strideX
      const oy = r * strideY
      // Only the pieces overlapping THIS sheet are inlined — so a 300-tile poster
      // never instantiates the whole tree per page (which would exhaust memory).
      const body = piecesIn(p.pieces, ox, oy, tileW, tileH)
      pagesHtml +=
        `<div class="page">` +
        `<svg xmlns="${SVG_NS}" viewBox="${ox} ${oy} ${tileW} ${tileH}" ` +
        `preserveAspectRatio="xMinYMin meet">` +
        `<g font-family="${FONT}">${body}</g></svg>` +
        tileMarks(p, r, c, rows, cols) +
        `</div>`
    }
  }

  const html =
    `<!doctype html><html><head><meta charset="utf-8"><style>` +
    `@page{size:${pwmm}mm ${phmm}mm;margin:0}` +
    `html,body{margin:0;padding:0}` +
    `.page{position:relative;width:${pwmm}mm;height:${phmm}mm;overflow:hidden;` +
    `background:${p.background};page-break-after:always}` +
    `.page:last-child{page-break-after:auto}` +
    `.page>svg{position:absolute;inset:0;width:100%;height:100%}` +
    `.cm{position:absolute;width:var(--l);height:var(--l);pointer-events:none}` +
    `.cm-tl{top:0;left:0;border-top:0.2mm solid #111;border-left:0.2mm solid #111}` +
    `.cm-tr{top:0;right:0;border-top:0.2mm solid #111;border-right:0.2mm solid #111}` +
    `.cm-bl{bottom:0;left:0;border-bottom:0.2mm solid #111;border-left:0.2mm solid #111}` +
    `.cm-br{bottom:0;right:0;border-bottom:0.2mm solid #111;border-right:0.2mm solid #111}` +
    `.lbl{position:absolute;bottom:1mm;left:0;right:0;text-align:center;` +
    `font:3mm/1 Arial,sans-serif;color:#888}` +
    `</style></head><body><svg xmlns="${SVG_NS}" width="0" height="0" style="position:absolute;overflow:hidden"><defs>${p.defs}</defs></svg>` +
    pagesHtml +
    `</body></html>`
  return { html, pages: rows * cols }
}

// A single, lazily-created offscreen window is REUSED across every export.
// Spawning a fresh BrowserWindow per call proved unreliable (the 2nd window's
// loadFile fails with ERR_FAILED on some Linux/GPU setups), whereas re-loading
// one persistent window is rock-solid. It is torn down with the app.
let exportWin: BrowserWindow | null = null
// Serialise renders so two exports never share the one window mid-print.
let renderChain: Promise<unknown> = Promise.resolve()

function getExportWindow(): BrowserWindow {
  if (exportWin && !exportWin.isDestroyed()) return exportWin
  exportWin = new BrowserWindow({
    show: false,
    width: 1024,
    height: 768,
    webPreferences: { offscreen: false, sandbox: false }
  })
  return exportWin
}

/** Releases the hidden export window so it never blocks app shutdown. */
export function destroyExportWindow(): void {
  if (exportWin && !exportWin.isDestroyed()) exportWin.destroy()
  exportWin = null
}

/** Renders an HTML document to a PDF buffer in the shared offscreen window. */
function htmlToPdf(html: string): Promise<Buffer> {
  const run = renderChain.then(async () => {
    const win = getExportWindow()
    const dir = mkdtempSync(join(tmpdir(), 'treemonk-export-'))
    const htmlPath = join(dir, 'tree.html')
    writeFileSync(htmlPath, html, 'utf-8')
    try {
      await win.loadFile(htmlPath)
      // Wait for embedded (base64) @font-face resources to finish loading, so a
      // chosen chart font actually applies instead of falling back.
      await win.webContents
        .executeJavaScript('document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true')
        .catch(() => undefined)
      // Let embedded avatar data-URLs decode and lay out before snapshotting.
      await new Promise((resolve) => setTimeout(resolve, 350))
      return await win.webContents.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
        margins: { top: 0, bottom: 0, left: 0, right: 0 }
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
  // Keep the chain alive even if this render rejects.
  renderChain = run.catch(() => undefined)
  return run
}

/** Save-dialog + format dispatch for a printable family-tree export. */
export async function exportTreeImage(
  win: BrowserWindow | null,
  payload: TreeExportPayload
): Promise<TreeExportResult | null> {
  const ext = payload.format === 'svg' ? 'svg' : 'pdf'
  const res = await dialog.showSaveDialog(win ?? undefined!, {
    title: 'Export tree',
    defaultPath: `${payload.fileName}.${ext}`,
    filters: [
      payload.format === 'svg'
        ? { name: 'SVG vector', extensions: ['svg'] }
        : { name: 'PDF document', extensions: ['pdf'] }
    ],
    // Linux/GTK does not confirm overwrites unless asked explicitly.
    properties: ['showOverwriteConfirmation', 'createDirectory']
  })
  if (res.canceled || !res.filePath) return null

  if (payload.format === 'svg') {
    writeFileSync(res.filePath, masterSvg(payload), 'utf-8')
    return { path: res.filePath, pages: 1 }
  }

  const { html, pages } =
    payload.pdfLayout === 'tiled' ? tiledHtml(payload) : singlePageHtml(payload)
  const pdf = await htmlToPdf(html)
  writeFileSync(res.filePath, pdf)
  return { path: res.filePath, pages }
}

/**
 * Renders a fully-formed HTML document (with its own @page CSS) to a multi-page
 * PDF and saves it where the user chooses. Used by the Dashboard's detailed
 * statistics export — the renderer composes the HTML, this just prints + saves.
 */
export async function exportHtmlPdf(
  win: BrowserWindow | null,
  html: string,
  defaultName: string,
  dialogTitle?: string
): Promise<{ path: string } | null> {
  const base =
    (defaultName || '').replace(/[\\/]+/g, '').replace(/\.pdf$/i, '').trim() || 'treemonk-report'
  const res = await dialog.showSaveDialog(win ?? undefined!, {
    title: dialogTitle ?? 'Export report',
    defaultPath: `${base}.pdf`,
    filters: [{ name: dialogTitle ? 'PDF' : 'PDF document', extensions: ['pdf'] }],
    properties: ['showOverwriteConfirmation', 'createDirectory']
  })
  if (res.canceled || !res.filePath) return null
  const pdf = await htmlToPdf(html)
  writeFileSync(res.filePath, pdf)
  return { path: res.filePath }
}

/** Fonts can be embedded in the SVG itself, and SVG images are not included in
 * document.images. Explicit decoding prevents partially painted PNGs/print jobs. */
async function waitForTemplateResources(win: BrowserWindow): Promise<void> {
  await win.webContents.executeJavaScript(`Promise.all([
    document.fonts.ready,
    ...Array.from(document.images, image => image.decode()),
    ...Array.from(document.querySelectorAll('svg image'), node => {
      const image = new Image(); image.src = node.getAttribute('href');
      return image.decode();
    })
  ]).then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))))`)
}

/** Record physical resolution so image editors preserve the selected paper size. */
function pngWithDpi(png: Buffer, dpi: number): Buffer {
  const chunk = Buffer.alloc(21)
  chunk.writeUInt32BE(9, 0)
  chunk.write('pHYs', 4, 'ascii')
  const pixelsPerMetre = Math.round(dpi / 0.0254)
  chunk.writeUInt32BE(pixelsPerMetre, 8)
  chunk.writeUInt32BE(pixelsPerMetre, 12)
  chunk[16] = 1 // metres
  let crc = 0xffffffff
  for (const byte of chunk.subarray(4, 17)) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  chunk.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 17)
  const parts: Buffer[] = [png.subarray(0, 8)]
  for (let offset = 8; offset < png.length;) {
    const end = offset + 12 + png.readUInt32BE(offset)
    const type = png.toString('ascii', offset + 4, offset + 8)
    if (type !== 'pHYs') parts.push(png.subarray(offset, end))
    if (type === 'IHDR') parts.push(chunk)
    offset = end
  }
  return Buffer.concat(parts)
}

/** Native Chromium capture at a fixed CSS-pixel viewport, independent of OS
 * display scaling and screen size. Each export owns its window and debugger,
 * so a simultaneous PDF/PNG cannot replace another export's document. */
export async function exportTemplatePng(
  parent: BrowserWindow | null,
  html: string,
  defaultName: string,
  width: number,
  height: number,
  dpi?: number
): Promise<{ path: string } | null> {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      width > 16384 || height > 16384 || width * height > 80_000_000) {
    throw new Error('PNG dimensions must be positive integers, at most 16384 pixels per side and 80 megapixels')
  }
  if (dpi !== undefined && (!Number.isFinite(dpi) || dpi < 1 || dpi > 1200)) {
    throw new Error('PNG resolution must be between 1 and 1200 DPI')
  }
  const base = (defaultName || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '')
    .replace(/\.png$/i, '').trim().slice(0, 120) || 'treemonk-family-tree'
  const result = await dialog.showSaveDialog(parent ?? undefined!, {
    title: templateExportDialogTitle('png'),
    defaultPath: `${base}.png`,
    filters: [{ name: 'PNG', extensions: ['png'] }],
    properties: ['showOverwriteConfirmation', 'createDirectory']
  })
  if (result.canceled || !result.filePath) return null
  const win = new BrowserWindow({
    show: false,
    ...(parent ? { parent } : {}),
    backgroundColor: '#ffffff',
    webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  })
  const dir = mkdtempSync(join(tmpdir(), 'treemonk-template-png-'))
  try {
    const file = join(dir, 'template.html')
    writeFileSync(file, html, 'utf-8')
    await win.loadFile(file)
    win.webContents.debugger.attach('1.3')
    await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile: false, screenWidth: width, screenHeight: height
    })
    // Print HTML uses millimetres. Override only the page container; its SVG
    // viewBox keeps artwork, curved text and safe margins in exact proportion.
    await win.webContents.insertCSS(`
      html, body { width:${width}px !important; height:${height}px !important; margin:0 !important; padding:0 !important; overflow:hidden !important; background:white !important; }
      body > svg { width:${width}px !important; height:${height}px !important; display:block !important; }
    `, { cssOrigin: 'user' })
    await waitForTemplateResources(win)
    const capture = await win.webContents.debugger.sendCommand('Page.captureScreenshot', {
      format: 'png', fromSurface: true, captureBeyondViewport: true,
      clip: { x: 0, y: 0, width, height, scale: 1 }
    })
    const png = Buffer.from(capture.data, 'base64')
    if (png.length < 24 || png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height) {
      throw new Error('PNG renderer returned an unexpected image size')
    }
    writeFileSync(result.filePath, dpi === undefined ? png : pngWithDpi(png, dpi))
    return { path: result.filePath }
  } finally {
    if (!win.isDestroyed()) {
      if (!win.webContents.isDestroyed() && win.webContents.debugger.isAttached()) win.webContents.debugger.detach()
      win.destroy()
    }
    rmSync(dir, { recursive: true, force: true })
  }
}

/** A dedicated window keeps the system print dialog independent of PDF exports.
 * Its lifetime includes the print callback, so images cannot disappear mid-job. */
export async function printTemplateHtml(
  parent: BrowserWindow | null,
  html: string,
  paper: 'A4' | 'A3' | 'A2' | 'A1',
  landscape: boolean
): Promise<boolean> {
  if (!['A4', 'A3', 'A2', 'A1'].includes(paper)) throw new Error('Unsupported paper size')
  const win = new BrowserWindow({
    show: false,
    ...(parent ? { parent } : {}),
    backgroundColor: '#ffffff',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  })
  const dir = mkdtempSync(join(tmpdir(), 'treemonk-template-print-'))
  const file = join(dir, 'template.html')
  try {
    writeFileSync(file, html, 'utf-8')
    await win.loadFile(file)
    await waitForTemplateResources(win)
    return await new Promise<boolean>((resolve, reject) => {
      win.webContents.print(
        { silent: false, printBackground: true, pageSize: paper, landscape },
        (success, reason) => {
          if (success) resolve(true)
          else if (/cancel/i.test(reason)) resolve(false)
          else reject(new Error(reason || 'Printing failed'))
        }
      )
    })
  } finally {
    if (!win.isDestroyed()) win.destroy()
    rmSync(dir, { recursive: true, force: true })
  }
}
