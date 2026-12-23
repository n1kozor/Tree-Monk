import AdmZip from 'adm-zip'
import { mkdtempSync, readdirSync, rmSync, statSync } from 'fs'
import { tmpdir } from 'os'
import { basename, join } from 'path'
import { exportGedcom, type GedcomExportOptions } from './export'

/**
 * GEDCOM *package*: one .zip holding the .ged plus its `media/` folder. A plain
 * export already writes the pictures next to the .ged, but that sibling folder
 * is easy to leave behind when the file travels to another machine — the zip
 * keeps them together the way Family Historian / FTM users expect.
 */
export function exportGedcomPackage(
  zipPath: string,
  personIds?: string[],
  opts: GedcomExportOptions = {}
): { mediaCount: number } {
  const tmp = mkdtempSync(join(tmpdir(), 'treemonk-gedzip-'))
  try {
    const gedName = `${basename(zipPath).replace(/\.zip$/i, '') || 'treemonk-export'}.ged`
    const { mediaCount } = exportGedcom(join(tmp, gedName), personIds, opts)
    const zip = new AdmZip()
    zip.addLocalFolder(tmp)
    zip.writeZip(zipPath)
    return { mediaCount }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

export function isGedcomPackage(filePath: string): boolean {
  return /\.zip$/i.test(filePath)
}

/** Extracts a GEDCOM package to a temp folder and finds its .ged (shallowest
 *  wins). The caller MUST call dispose() — the two-step import keeps the folder
 *  while the user checks the character-set preview. Null = no GEDCOM inside. */
export function extractGedcomPackage(zipPath: string): { gedPath: string; dispose: () => void } | null {
  const tmp = mkdtempSync(join(tmpdir(), 'treemonk-gedzip-'))
  const dispose = (): void => rmSync(tmp, { recursive: true, force: true })
  try {
    new AdmZip(zipPath).extractAllTo(tmp, /* overwrite */ true)
    const ged = findGedcom(tmp)
    if (!ged) {
      dispose()
      return null
    }
    return { gedPath: ged, dispose }
  } catch (err) {
    dispose()
    throw err
  }
}

/** Breadth-first search for a .ged/.gedcom file under `dir`. */
function findGedcom(dir: string): string | null {
  const queue = [dir]
  while (queue.length) {
    const d = queue.shift()!
    const entries = readdirSync(d)
    const hit = entries.find((n) => /\.(ged|gedcom)$/i.test(n) && statSync(join(d, n)).isFile())
    if (hit) return join(d, hit)
    for (const n of entries) {
      const p = join(d, n)
      if (statSync(p).isDirectory() && n !== '__MACOSX') queue.push(p)
    }
  }
  return null
}
