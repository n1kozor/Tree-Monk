/**
 * Character sets the GEDCOM importer can read (decoding: main/gedcom/encoding.ts).
 * Order = the order the import dialog offers them in.
 */
export const GEDCOM_ENCODINGS = [
  'utf-8',
  'ansel',
  'windows-1250',
  'windows-1252',
  'windows-1251',
  'iso-8859-2',
  'cp852',
  'cp850',
  'cp437',
  'cp866',
  'macintosh',
  'utf-16le',
  'utf-16be',
  // ANSEL bytes that an exporter wrapped into UTF-8 one by one ("Mâarta")
  'ansel-utf8'
] as const

export type GedcomEncoding = (typeof GEDCOM_ENCODINGS)[number]

export function isGedcomEncoding(v: unknown): v is GedcomEncoding {
  return typeof v === 'string' && (GEDCOM_ENCODINGS as readonly string[]).includes(v)
}
