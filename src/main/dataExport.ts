import { dialog, type BrowserWindow } from 'electron'
import { writeFileSync, copyFileSync } from 'fs'
import { getDb } from './db/connection'
import { treeAsJson } from './db/jsonExport'
import { activeDbFile } from './workspaces'

const stamp = (): string => new Date().toISOString().slice(0, 10)

export async function exportJson(win: BrowserWindow | null): Promise<{ path: string } | null> {
  const res = await dialog.showSaveDialog(win ?? undefined!, {
    defaultPath: `treemonk-${stamp()}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['showOverwriteConfirmation', 'createDirectory']
  })
  if (res.canceled || !res.filePath) return null
  writeFileSync(res.filePath, treeAsJson(), 'utf-8')
  return { path: res.filePath }
}

/**
 * Exports the raw SQLite database file (a complete, re-openable copy). The WAL is
 * checkpointed first so the copied file is fully consistent.
 */
export async function exportDatabase(win: BrowserWindow | null): Promise<{ path: string } | null> {
  const res = await dialog.showSaveDialog(win ?? undefined!, {
    defaultPath: `treemonk-${stamp()}.db`,
    filters: [{ name: 'SQLite', extensions: ['db', 'sqlite'] }],
    properties: ['showOverwriteConfirmation', 'createDirectory']
  })
  if (res.canceled || !res.filePath) return null

  // Flush the WAL into the main .db so the copy is a consistent point-in-time.
  try {
    getDb().pragma('wal_checkpoint(TRUNCATE)')
  } catch {
    /* ignore */
  }
  copyFileSync(activeDbFile(), res.filePath)
  return { path: res.filePath }
}
