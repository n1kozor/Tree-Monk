import { Documents, People } from '../main/db/repo'
import { readMediaFile, writeMediaFile } from './storage'
import { documentKindOf, endingForMimeType, fileEnding, mimeTypeOf } from '@shared/fileTypes'
import type { DocumentRecord } from '@shared/types'

/**
 * Browser media layer for the LOCAL web build. Files live in the browser's own
 * storage (never uploaded anywhere); documents reference them with an
 * `opfs:media/<name>` pseudo-path. A docId → URL registry backs the renderer's
 * mediaUrl()/mediaThumb(): blob URLs for stored files, the http(s) URL itself
 * for remote (GEDCOM/FamilySearch) media.
 */

const registry = new Map<string, string>()
;(window as unknown as { __tmMediaUrls?: Map<string, string> }).__tmMediaUrls = registry

const opfsName = (filePath: string): string | null =>
  filePath.startsWith('opfs:media/') ? filePath.slice('opfs:media/'.length) : null

async function urlForDoc(doc: DocumentRecord): Promise<string | null> {
  if (/^https?:\/\//i.test(doc.filePath)) return doc.filePath
  const name = opfsName(doc.filePath)
  if (!name) return null
  const bytes = await readMediaFile(name)
  if (!bytes) return null
  return URL.createObjectURL(new Blob([bytes.slice()], { type: doc.mimeType ?? mimeTypeOf(name) }))
}

/** (Re)build the registry for every document. Call at boot and after imports. */
export async function rebuildMediaRegistry(): Promise<void> {
  for (const doc of Documents.list()) {
    if (registry.has(doc.id)) continue
    const url = await urlForDoc(doc)
    if (url) registry.set(doc.id, url)
  }
}

async function registerDoc(doc: DocumentRecord): Promise<void> {
  const url = await urlForDoc(doc)
  if (url) registry.set(doc.id, url)
}

/** Store picked/dropped files and create documents attached to `personId`. */
export async function importFilesWeb(files: File[], personId?: string): Promise<DocumentRecord[]> {
  const out: DocumentRecord[] = []
  for (const file of files) {
    const id = crypto.randomUUID()
    const name = `${id}${fileEnding(file.name) || '.bin'}`
    await writeMediaFile(name, new Uint8Array(await file.arrayBuffer()))
    const doc = Documents.create(
      {
        title: file.name.replace(/\.[^.]+$/, ''),
        kind: documentKindOf(file.name),
        filePath: `opfs:media/${name}`,
        mimeType: file.type || mimeTypeOf(file.name),
        personIds: personId ? [personId] : []
      },
      id
    )
    await registerDoc(doc)
    out.push(doc)
  }
  return out
}

/** The system's file picker; nothing when it is closed without a choice. */
function pickFiles(accept?: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = multiple
    if (accept) input.accept = accept
    input.onchange = () => resolve(Array.from(input.files ?? []))
    input.oncancel = () => resolve([])
    input.click()
  })
}

/** Files of any kind, stored as documents of `personId`. */
export async function pickAndImportFiles(personId?: string): Promise<DocumentRecord[]> {
  return importFilesWeb(await pickFiles(undefined, true), personId)
}

export async function pickTextFile(accept: string): Promise<string | null> {
  const [file] = await pickFiles(accept)
  return file ? file.text() : null
}

/** The name and the raw bytes: a GEDCOM file is decoded by its own character set. */
export async function pickBinaryFile(accept: string): Promise<{ name: string; bytes: Uint8Array } | null> {
  const [file] = await pickFiles(accept)
  return file ? { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } : null
}

/** Save a clipboard/board data-URL image as a stored document. */
export async function importDataUrlWeb(dataUrl: string, personId?: string): Promise<DocumentRecord | null> {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(dataUrl)
  if (!m) return null
  const mime = m[1].toLowerCase()
  const bin = atob(m[2])
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const id = crypto.randomUUID()
  const name = `${id}${endingForMimeType(mime) ?? '.png'}`
  await writeMediaFile(name, bytes)
  const doc = Documents.create(
    { kind: 'photo', filePath: `opfs:media/${name}`, mimeType: mime, personIds: personId ? [personId] : [] },
    id
  )
  await registerDoc(doc)
  return doc
}

/** Records a web link as a document (mirrors main/media.ts createLinkDocument). */
export function createLinkDocumentWeb(url: string, title: string, personId?: string): DocumentRecord | null {
  const u = url.trim()
  if (!/^https?:\/\//i.test(u)) return null
  const doc = Documents.create({
    title: title.trim() || u,
    kind: 'other',
    filePath: u,
    mimeType: 'text/uri-list',
    personIds: personId ? [personId] : []
  })
  registry.set(doc.id, u)
  return doc
}

/** Open a stored document: links in a new tab, stored files via blob URL. */
export async function openDocumentWeb(documentId: string): Promise<void> {
  const doc = Documents.get(documentId)
  if (!doc) return
  const url = registry.get(doc.id) ?? (await urlForDoc(doc))
  if (url) window.open(url, '_blank', 'noopener')
}

/** Base64 data URL of a stored document (tree-export embeds avatars with it). */
export async function documentDataUrlWeb(documentId: string): Promise<string | null> {
  const doc = Documents.get(documentId)
  if (!doc) return null
  const name = opfsName(doc.filePath)
  if (!name) return null
  const bytes = await readMediaFile(name)
  if (!bytes) return null
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return `data:${doc.mimeType ?? 'application/octet-stream'};base64,${btoa(bin)}`
}

/** Avatar picker: import one image and set it as the person's profile photo. */
export async function setPersonAvatarWeb(personId: string): Promise<ReturnType<typeof People.update> | null> {
  const [doc] = await importFilesWeb(await pickFiles('image/*'), personId)
  return doc ? People.update(personId, { profilePhotoId: doc.id, profilePhotoCrop: null }) : null
}

/** Trigger a browser download of raw bytes/text. */
export function downloadFile(name: string, data: Uint8Array | string, type = 'application/octet-stream'): void {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : new Blob([data.slice()], { type })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
