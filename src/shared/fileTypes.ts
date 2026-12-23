import type { DocumentKind } from './types'

/** What is in a file, by the ending of its name; the usual one of several comes first. */
const TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.rtf': 'application/rtf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.csv': 'text/csv',
  '.zip': 'application/zip',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.ged': 'application/x-gedcom'
}

/** The ending of a file's name, with the dot and in small letters; '' without one. */
export const fileEnding = (name: string): string => /\.[^./\\]+$/.exec(name)?.[0].toLowerCase() ?? ''

export const mimeTypeOf = (name: string): string => TYPES[fileEnding(name)] ?? 'application/octet-stream'

export const documentKindOf = (name: string): DocumentKind => (mimeTypeOf(name).startsWith('image/') ? 'photo' : 'other')

/** The ending for a kind of picture or document, as a web server or the clipboard names it. */
export const endingForMimeType = (type: string): string | undefined =>
  type === 'image/jpg' ? '.jpg' : Object.keys(TYPES).find((ending) => TYPES[ending] === type)
