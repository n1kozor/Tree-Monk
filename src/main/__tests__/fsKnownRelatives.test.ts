import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import initSqlJs from 'sql.js'
import { WasmDatabase } from '../../web/sqlite-adapter'
import { SCHEMA_SQL } from '../db/schema'
import { applyMigrations } from '../db/migrations'

// Two trees and a FamilySearch that exist only here.
let open: WasmDatabase
const here = vi.hoisted(() => ({ profile: '' }))
vi.mock('electron', () => ({
  app: { getPath: () => here.profile, getVersion: () => '0', getName: () => 'TreeMonk' },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: {}
}))
vi.mock('../db/admin', () => ({ wipeDatabase: vi.fn() }))
vi.mock('../geo', () => ({ placeLang: () => 'en' }))
vi.mock('../db/connection', () => ({ getDb: () => open, mediaDir: () => here.profile, resolveMediaPath: (path: string) => path }))

here.profile = mkdtempSync(join(tmpdir(), 'tm-relatives-'))
const session = Buffer.from(JSON.stringify({ a: 'token', r: null, t: Date.now() })).toString('base64')
writeFileSync(join(here.profile, 'fs-session.bin'), `b64:${session}`)
afterAll(() => rmSync(here.profile, { recursive: true, force: true }))

vi.stubEnv('MAIN_VITE_FS_ENV', 'production')
const { cancelFamilySearchImport, familySearchSyncPreview, importFromFamilySearch, isSignedIn, syncPersonRelatives } =
  await import('../familysearch')
const { AppSettings, People } = await import('../db/repo')
isSignedIn()

/** The children somebody has there. Nobody was imported with theirs. */
let children: Record<string, string[]>
let asked: string[]
/** Something that happens as soon as so many requests have been made. */
let after: { requests: number; happens: () => void } | null
let broken: string | null

const minta = (id: string): object => ({
  id,
  names: [{ preferred: true, nameForms: [{ parts: [{ type: 'http://gedcomx.org/Given', value: 'Pál' }] }] }]
})

beforeEach(() => {
  children = {}
  asked = []
  after = null
  broken = null
  vi.stubGlobal('fetch', async (address: string) => {
    const { pathname } = new URL(address)
    asked.push(pathname)
    if (after && asked.length >= after.requests) {
      const { happens } = after
      after = null
      happens()
    }
    const [, fid, path = ''] = /\/persons\/([^/]+)(\/.*)?$/.exec(pathname) ?? []
    if (!fid) return Response.json({ persons: [minta('ROOT-1')] })
    if (path === broken) return new Response(null, { status: 403 })
    if (!path) return Response.json({ persons: [minta(fid)] })
    if (path === '/families') {
      const families = Object.entries(children)
        .flatMap(([parent, theirs]) => theirs.map((child) => ({ parent, child })))
        .filter(({ parent, child }) => parent === fid || child === fid)
      return Response.json({
        persons: families.flatMap(({ parent, child }) => [parent, child]).map(minta),
        childAndParentsRelationships: families.map(({ parent, child }) => ({
          parent1: { resourceId: parent },
          child: { resourceId: child }
        }))
      })
    }
    return new Response(null, { status: 204 })
  })
})

const newTree = async (): Promise<WasmDatabase> => {
  const SQL = await initSqlJs()
  open = new WasmDatabase(new SQL.Database())
  open.exec(SCHEMA_SQL)
  applyMigrations(open as never)
  return open
}
const add = (fsId: string): string => People.create({ givenName: 'Pál', surname: '', fsId }).id
/** As an import leaves it that did not go as far as their children. */
const imported = (known: Record<string, string[]>): void => AppSettings.set('fs_rel_snapshot', JSON.stringify(known))
const listed = (key = 'fs_rel_snapshot'): Record<string, string[]> => JSON.parse(AppSettings.get(key) ?? '{}')

const lookAt = async (id: string, isOneOfMany = true) => {
  const answer = await familySearchSyncPreview(id, isOneOfMany)
  if ('error' in answer) throw new Error(answer.error)
  return { news: answer.newRelatives.map(({ fid }) => fid), isFirstLook: answer.isFirstLook }
}

describe('relatives that are new on FamilySearch', () => {
  it('compares with what the open tree knows, also after another one was open', async () => {
    children = { 'ONE-1': ['KID-1'], 'TWO-2': ['KID-2'] }
    const first = await newTree()
    const one = add('ONE-1')
    imported({ 'ONE-1': ['KID-1'] })
    const second = await newTree()
    const two = add('TWO-2')
    imported({ 'TWO-2': ['KID-2'] })

    open = first
    expect((await lookAt(one)).news).toEqual([])
    open = second
    expect((await lookAt(two)).news).toEqual([])
    children['TWO-2'].push('KID-3')
    expect((await lookAt(two)).news).toEqual(['KID-3'])

    // Nor does it write down there what belongs to the other one.
    await syncPersonRelatives(two)
    expect(listed()).toEqual({ 'TWO-2': ['KID-2', 'KID-3'] })
  })

  it('takes who is there at the first look for known if nothing was recorded', async () => {
    children = { 'ONE-1': ['KID-1'] }
    await newTree()
    const one = add('ONE-1')
    expect(await lookAt(one)).toEqual({ news: [], isFirstLook: true })
    children['ONE-1'].push('KID-2')
    expect(await lookAt(one)).toEqual({ news: ['KID-2'], isFirstLook: false })
    // Whoever looks at this one person is offered everybody who is not in the tree.
    expect((await lookAt(one, false)).news).toEqual(['KID-1', 'KID-2'])

    await vi.waitFor(() => expect(listed('fs_rel_seen')).toEqual({ 'ONE-1': ['KID-1'] }), 4000)
    expect(listed()).toEqual({})
  })

  it('does not take a list for known that could not be had', async () => {
    children = { 'ONE-1': ['KID-1'] }
    await newTree()
    const one = add('ONE-1')
    broken = '/families'
    expect(await lookAt(one)).toEqual({ news: [], isFirstLook: false })
    broken = null
    expect(await lookAt(one)).toEqual({ news: [], isFirstLook: true })
  })

  it('does not compare somebody with a tree that was opened meanwhile', async () => {
    const other = await newTree()
    await newTree()
    const one = add('ONE-1')
    after = { requests: 1, happens: () => (open = other) }
    expect(await familySearchSyncPreview(one, true)).toEqual({ error: 'FAILED' })
  })
})

describe('an import while another tree is opened', () => {
  it('ends, and leaves nothing in the other one', async () => {
    // Two hundred generations.
    children = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`OLD-${i + 1}`, [i ? `OLD-${i}` : 'ROOT-1']]))
    const other = await newTree()
    const mine = await newTree()
    const arrived: WasmDatabase[] = []
    after = {
      requests: 40,
      happens: () => {
        cancelFamilySearchImport()
        open = other
      }
    }
    await importFromFamilySearch({ root: 'ROOT-1', ascend: 200, depth: 2 }, () => undefined, () => arrived.push(open))
    expect(asked.length).toBeLessThan(80)
    expect(arrived.length).toBeGreaterThan(0)
    expect(listed()).toEqual({})
    open = mine
    expect(listed()).toEqual({})
  }, 30_000)
})
