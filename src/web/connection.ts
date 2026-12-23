import type Database from 'better-sqlite3'
import initSqlJs from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { applyAuditSchema, Audit } from '../main/db/audit'
import { SCHEMA_SQL } from '../main/db/schema'
import { applyMigrations } from '../main/db/migrations'
import { WasmDatabase } from './sqlite-adapter'
import { loadDbBytes, saveDbBytes, requestPersistentStorage } from './storage'

// Browser replacement for src/main/db/connection.ts (aliased in the web Vite
// config): the whole repository/domain layer runs unchanged on a WASM SQLite.
// The database lives in the browser's own storage (OPFS/IndexedDB), and every
// change is saved there a moment later. Nothing leaves the user's machine.

let db: WasmDatabase | null = null
let persistTimer: ReturnType<typeof setTimeout> | null = null
let persistChain: Promise<void> = Promise.resolve()

function schedulePersist(): void {
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => void persistNow(), 800)
}

/** Flush the current database bytes to browser storage immediately. */
export function persistNow(): Promise<void> {
  if (!db) return Promise.resolve()
  if (persistTimer) {
    clearTimeout(persistTimer)
    persistTimer = null
  }
  const bytes = db.export()
  persistChain = persistChain.then(() => saveDbBytes(bytes)).catch(() => undefined)
  return persistChain
}

type SqlJsStatic = Awaited<ReturnType<typeof initSqlJs>>
let sqlJs: SqlJsStatic | null = null
async function engine(): Promise<SqlJsStatic> {
  if (!sqlJs) sqlJs = await initSqlJs({ locateFile: () => wasmUrl })
  return sqlJs
}

/**
 * Restores the user's database from the browser's storage, or starts an empty
 * one. Returns whether there was one.
 */
export async function initLocalDb(bytes?: Uint8Array | null): Promise<boolean> {
  const SQL = await engine()
  requestPersistentStorage()
  const stored = bytes ?? (await loadDbBytes())
  await openLocal(stored ? new SQL.Database(stored) : new SQL.Database())
  return !!stored
}

/** Brings the database up to date and starts the change history, which merging
 *  people and emptying the tree count on too. */
async function openLocal(database: InstanceType<SqlJsStatic['Database']>): Promise<void> {
  db = new WasmDatabase(database, schedulePersist)
  const d = db as unknown as Database.Database
  d.exec(SCHEMA_SQL)
  applyMigrations(d)
  applyAuditSchema(d)
  Audit.enable()
  await persistNow()
}

/** Swap in a whole replacement database (backup restore / sample load). */
export async function replaceLocalDb(bytes: Uint8Array): Promise<void> {
  const SQL = await engine()
  db?.close()
  await openLocal(new SQL.Database(bytes))
}

/** Raw bytes of the live database — downloads (backup / DB export). */
export function exportDbBytes(): Uint8Array {
  if (!db) throw new Error('Database not initialised')
  return db.export()
}

/**
 * Drop-in for the Electron main process's getDb(). Typed as better-sqlite3's
 * Database so the repository layer (written against it) type-checks unchanged;
 * the WASM adapter implements the synchronous subset the app actually calls.
 */
export function getDb(): Database.Database {
  if (!db) throw new Error('Database not initialised — call initLocalDb() first')
  return db as unknown as Database.Database
}

// Filesystem helpers the Node connection exposes. The browser build stores
// media in OPFS/IndexedDB (see storage.ts + media-web.ts); these path shapes
// only need to be stable identifiers.
export function dataDir(): string {
  return '/local'
}
export function mediaDir(): string {
  return 'opfs:media'
}
export function resolveMediaPath(filePath: string): string {
  return filePath
}
export function closeDb(): void {
  db?.close()
  db = null
}
