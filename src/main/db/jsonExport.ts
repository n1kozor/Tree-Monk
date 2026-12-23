import { getDb } from './connection'

/**
 * The whole tree as JSON: every table of family data, row by row. A plain copy
 * that anybody can read, and nothing of the family is missing from it. What is
 * left out is meant to be: such a file is easily passed on, so it must not carry
 * the settings (the FamilySearch sign-in is among them) or the change log.
 */
export function treeAsJson(): string {
  const db = getDb()
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all() as { name: string }[]
  const rows: Record<string, unknown[]> = {}
  for (const { name } of tables) {
    if (name === 'settings' || /audit/i.test(name)) continue
    rows[name] = db.prepare(`SELECT * FROM "${name}"`).all()
  }
  return JSON.stringify(
    { app: 'TreeMonk', kind: 'full-json-export', exportedAt: new Date().toISOString(), tables: rows },
    null,
    2
  )
}
