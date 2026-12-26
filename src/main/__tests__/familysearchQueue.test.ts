import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const here = vi.hoisted(() => ({ profile: '', people: new Map<string, { id: string; fsId: string }>() }))

vi.mock('electron', () => ({
  app: { getPath: () => here.profile, getVersion: () => '0', getName: () => 'TreeMonk' },
  safeStorage: { isEncryptionAvailable: () => false },
  shell: {}
}))
vi.mock('../db/admin', () => ({ wipeDatabase: vi.fn() }))
vi.mock('../geo', () => ({ placeLang: () => 'en' }))
vi.mock('../fsRemovals', () => ({ detectFsRemovals: () => [] }))
vi.mock('../db/connection', () => {
  const db = { prepare: () => ({ all: () => [], get: () => ({ n: 0 }) }) }
  return { getDb: () => db }
})
vi.mock('../db/repo', () => ({
  AppSettings: { get: () => null, set: vi.fn() },
  People: { get: (id: string) => here.people.get(id), findByFsId: () => undefined }
}))

here.profile = mkdtempSync(join(tmpdir(), 'tm-queue-'))
const session = Buffer.from(JSON.stringify({ a: 'token', r: null, t: Date.now() })).toString('base64')
writeFileSync(join(here.profile, 'fs-session.bin'), `b64:${session}`)
afterAll(() => rmSync(here.profile, { recursive: true, force: true }))

// Elsewhere the tree is selected first, with requests of its own.
vi.stubEnv('MAIN_VITE_FS_ENV', 'production')
const { familySearchSyncPreview, isSignedIn, syncPersonFromFamilySearch, takeCompared } = await import('../familysearch')

/** The people in the order in which they were asked for. */
let asked: string[] = []
let answerTo: (person: string, path: string) => Response

const person = (id: string): Response =>
  Response.json({ persons: [{ id, names: [{ preferred: true, nameForms: [{ fullText: 'Pál Minta' }] }], facts: [] }] })

beforeEach(() => {
  asked = []
  here.people.clear()
  answerTo = (id, path) => (path.endsWith(id) ? person(id) : new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', async (url: string) => {
    const { pathname } = new URL(url)
    const id = /persons\/([^/]+)/.exec(pathname)?.[1] ?? ''
    asked.push(id)
    await new Promise((resolve) => setTimeout(resolve, 5))
    return answerTo(id, pathname)
  })
})

const link = (fsId: string): string => {
  here.people.set(fsId, { id: fsId, fsId })
  return fsId
}

describe('requests to FamilySearch', () => {
  it('asks for whoever was clicked on before the rest of the tree', async () => {
    expect(isSignedIn()).toBe(true)
    const tree = Array.from({ length: 12 }, (_, i) => familySearchSyncPreview(link(`TREE-${i}`), true))
    await vi.waitFor(() => expect(asked.length).toBeGreaterThan(3))
    const before = asked.length
    await familySearchSyncPreview(link('CLICKED'))
    const last = asked.lastIndexOf('CLICKED')
    expect(asked.filter((id) => id === 'CLICKED')).toHaveLength(7)
    expect(last - before).toBeLessThan(10)
    await Promise.all(tree)
    expect(asked).toHaveLength(13 * 7)
  }, 20_000)

  it('does not download again what has just been compared, but only once', async () => {
    await familySearchSyncPreview(link('SEEN'))
    const from = takeCompared('SEEN')
    expect(asked).toHaveLength(7)
    expect(await syncPersonFromFamilySearch({ fid: 'SEEN', from })).toHaveLength(1)
    expect(asked).toHaveLength(7)
    expect(takeCompared('SEEN')).toBeNull()
  })

  it('does not keep what belongs to somebody else, is one of many or is incomplete', async () => {
    await familySearchSyncPreview(link('ONE'))
    expect(takeCompared('OTHER')).toBeNull()
    await familySearchSyncPreview(link('MANY'), true)
    expect(takeCompared('MANY')).toBeNull()
    answerTo = (id, path) => (path.endsWith('/notes') ? new Response('', { status: 500 }) : path.endsWith(id) ? person(id) : new Response(null, { status: 204 }))
    await familySearchSyncPreview(link('PART'))
    expect(takeCompared('PART')).toBeNull()
  })

  it('does not take somebody for deleted because FamilySearch did not answer', async () => {
    answerTo = () => new Response('', { status: 500 })
    expect(await familySearchSyncPreview(link('BUSY'))).toEqual({ error: 'FAILED' })
    answerTo = (id, path) => new Response(null, { status: path.endsWith(id) ? 410 : 404 })
    expect(await familySearchSyncPreview(link('GONE'))).toEqual({ error: 'FS_NOT_FOUND' })
  })
})
