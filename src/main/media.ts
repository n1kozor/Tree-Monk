import { app, dialog, shell, BrowserWindow } from 'electron'
import { mediaAuthHeaders } from './familysearch'
import { copyFileSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'fs'
import { writeFile as writeFileAsync } from 'fs/promises'
import { basename, extname, join } from 'path'
import { randomUUID } from 'crypto'
import { mediaDir, resolveMediaPath } from './db/connection'
import { warmThumbnails } from './mediaProtocol'
import { Documents, People } from './db/repo'
import { documentKindOf, endingForMimeType, fileEnding, mimeTypeOf } from '@shared/fileTypes'
import type { DocumentRecord, MediaDownloadProgress, Person } from '@shared/types'

/** Opens a file picker (ANY file type), copies chosen files into storage. */
export async function importDocuments(
  win: BrowserWindow | null,
  personId?: string
): Promise<DocumentRecord[]> {
  const result = await dialog.showOpenDialog(win ?? undefined!, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: '*', extensions: ['*'] }]
  })
  if (result.canceled) return []
  return result.filePaths.map((src) => copyAndRecord(src, personId))
}

/** Imports files given their absolute paths (e.g. dropped onto the board). */
export function importDocumentPaths(paths: string[], personId?: string): DocumentRecord[] {
  return paths.filter((p) => existsSync(p)).map((src) => copyAndRecord(src, personId))
}

/**
 * Saves an inlined image (a `data:image/...;base64,...` URL) into media storage
 * and records it — used for clipboard paste and in-app image drops that have no
 * filesystem path. Returns null for a non-image / malformed data URL.
 */
export function importImageDataUrl(dataUrl: string, personId?: string): DocumentRecord | null {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(dataUrl)
  if (!m) return null
  const mime = m[1].toLowerCase()
  const ext = endingForMimeType(mime) ?? '.png'
  const id = randomUUID()
  const dest = join(mediaDir(), `${id}${ext}`)
  writeFileSync(dest, Buffer.from(m[2], 'base64'))
  return Documents.create(
    {
      kind: 'photo',
      filePath: dest,
      mimeType: mime,
      personIds: personId ? [personId] : []
    },
    id
  )
}

/** Copies one file into media storage and inserts a document row. */
export function copyAndRecord(src: string, personId?: string): DocumentRecord {
  const ext = fileEnding(src)
  const id = randomUUID()
  const dest = join(mediaDir(), `${id}${ext}`)
  copyFileSync(src, dest)
  return Documents.create({
    title: basename(src, extname(src)),
    kind: documentKindOf(src),
    filePath: dest,
    mimeType: mimeTypeOf(src),
    personIds: personId ? [personId] : []
  }, id)
}

/** Opens an image picker and sets the chosen image as the person's avatar. */
export async function setPersonAvatar(
  win: BrowserWindow | null,
  personId: string
): Promise<Person | null> {
  const result = await dialog.showOpenDialog(win ?? undefined!, {
    properties: ['openFile'],
    filters: [{ name: 'JPG, PNG, GIF, WEBP, BMP', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'] }]
  })
  if (result.canceled || !result.filePaths[0]) return null
  const doc = copyAndRecord(result.filePaths[0], personId)
  // A fresh photo invalidates any previous framing → reset to centred.
  return People.update(personId, { profilePhotoId: doc.id, profilePhotoCrop: null })
}

function extFromUrl(url: string): string | null {
  const m = /\.(jpe?g|png|gif|webp|bmp|tiff?|svg)(\?|$)/i.exec(url)
  if (!m) return null
  const e = m[1].toLowerCase()
  return '.' + (e === 'jpeg' ? 'jpg' : e)
}

/**
 * Background job: downloads every photo document that is still a remote http(s)
 * URL (e.g. imported from a GEDCOM `OBJE > FILE`) into local media storage and
 * repoints the document at the local file — so it renders inline and can serve
 * as a profile photo. Reports progress via `onProgress`. Failures (auth-gated or
 * dead URLs) are counted and skipped, leaving that document's URL untouched.
 */
export async function downloadRemoteMedia(
  onProgress?: (p: MediaDownloadProgress) => void
): Promise<MediaDownloadProgress> {
  const docs = Documents.remotePhotos()
  const prog: MediaDownloadProgress = { done: 0, total: docs.length, ok: 0, failed: 0 }
  onProgress?.({ ...prog })
  if (docs.length === 0) return prog

  // Throttle progress so a 10k-image run doesn't flood the renderer with one IPC
  // message (and re-render) per image — emit at most a few times per second.
  let lastEmit = 0
  const emit = (force = false): void => {
    const now = Date.now()
    if (force || now - lastEmit >= 300) {
      lastEmit = now
      onProgress?.({ ...prog })
    }
  }

  // A small worker pool: downloads are network-bound, so a few in flight is far
  // faster than one-at-a-time, without saturating the main thread. Thumbnail
  // decoding is CPU-heavy and runs on THIS thread, so it is NOT done here —
  // decoding hundreds of multi-megapixel photos inline is what used to freeze
  // the whole app during the image phase. Warm-up runs afterwards, spread out.
  const CONCURRENCY = 3
  // Only id+path are kept for the warm-up pass — holding every photo's bytes
  // would balloon memory on a large import; the file is re-read one at a time.
  const downloaded: { id: string; dest: string }[] = []
  let next = 0
  const worker = async (): Promise<void> => {
    for (;;) {
      const i = next++
      if (i >= docs.length) return
      const doc = docs[i]
      try {
        const res = await fetch(doc.filePath, {
          headers: { 'User-Agent': 'TreeMonk', Accept: 'image/*', ...mediaAuthHeaders(doc.filePath) },
          redirect: 'follow',
          // Photos are large, so the ceiling is generous — but it must exist:
          // one stalled download would otherwise pin a worker forever and the
          // media pass would never report as finished.
          signal: AbortSignal.timeout(120_000)
        })
        if (res.ok) {
          const buf = Buffer.from(await res.arrayBuffer())
          const ct = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
          // Not every server names the type rightly: only a picture or a PDF is believed.
          const told = /^(image\/|application\/pdf$)/.test(ct) ? endingForMimeType(ct) : undefined
          const ext = told ?? extFromUrl(doc.filePath) ?? '.jpg'
          const dest = join(mediaDir(), `${doc.id}${ext}`)
          await writeFileAsync(dest, buf)
          Documents.setFile(doc.id, dest, mimeTypeOf(dest), documentKindOf(dest))
          downloaded.push({ id: doc.id, dest })
          prog.ok++
        } else {
          prog.failed++
        }
      } catch {
        prog.failed++
      }
      prog.done++
      emit()
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, docs.length) }, worker))
  emit(true)

  // Pre-warm avatar-size thumbnails AFTER the downloads, one at a time with a
  // breather between each, so the decodes never stall the UI; anything not
  // warmed here is generated lazily (and cached) on first view anyway.
  void (async () => {
    const { readFile } = await import('fs/promises')
    for (const d of downloaded) {
      try {
        const buf = await readFile(d.dest)
        await warmThumbnails(d.id, d.dest, buf, [128])
      } catch {
        /* on-demand path covers it */
      }
      await new Promise((r) => setTimeout(r, 25))
    }
  })()
  return prog
}

/**
 * Microsoft Store (MSIX) builds virtualize AppData writes: this process sees
 * `…\AppData\Roaming\treemonk\…`, but the file physically lives under the
 * package's `…\AppData\Local\Packages\<family>\LocalCache\Roaming\…`. An
 * external program (PDF reader, Office…) looks at the literal path OUTSIDE the
 * container and reports "file not found" for a file that exists for us. Map the
 * virtual path to its real on-disk location before handing it out.
 */
function externallyVisiblePath(filePath: string): string {
  if (!process.windowsStore) return filePath
  const roaming = app.getPath('appData')
  const localAppData = process.env.LOCALAPPDATA
  if (!localAppData || !filePath.toLowerCase().startsWith(roaming.toLowerCase())) return filePath
  const rel = filePath.slice(roaming.length)
  try {
    const pkgRoot = join(localAppData, 'Packages')
    for (const family of readdirSync(pkgRoot)) {
      const real = join(pkgRoot, family, 'LocalCache', 'Roaming') + rel
      if (existsSync(real)) return real
    }
  } catch {
    /* Packages dir unreadable — keep the virtual path */
  }
  return filePath
}

/** Opens a stored document — an external URL in the browser, else the OS app. */
export function openDocument(documentId: string): void {
  const doc = Documents.get(documentId)
  if (!doc) return
  if (/^https?:\/\//i.test(doc.filePath)) {
    void shell.openExternal(doc.filePath)
    return
  }
  const filePath = resolveMediaPath(doc.filePath)
  if (existsSync(filePath)) void shell.openPath(externallyVisiblePath(filePath))
}

/** Records a web link as a source/document attached to a person. */
export function createLinkDocument(
  url: string,
  title: string,
  personId?: string
): DocumentRecord | null {
  const u = url.trim()
  if (!/^https?:\/\//i.test(u)) return null
  return Documents.create({
    title: title.trim() || u,
    kind: 'other',
    filePath: u,
    mimeType: 'text/uri-list',
    personIds: personId ? [personId] : []
  })
}

/** Returns a base64 data URL for a stored document so the renderer can show it. */
export function documentDataUrl(documentId: string): string | null {
  const doc = Documents.get(documentId)
  if (!doc) return null
  const filePath = resolveMediaPath(doc.filePath)
  if (!existsSync(filePath)) return null
  const buf = readFileSync(filePath)
  const mime = doc.mimeType ?? 'application/octet-stream'
  return `data:${mime};base64,${buf.toString('base64')}`
}
