import { beforeEach, describe, expect, it, vi } from 'vitest'
import { refreshFsPerson } from '../fsPersonSync'
import { People } from '../db/repo'
import { isSignedIn, syncPersonFromFamilySearch, syncPersonRelatives, takeCompared } from '../familysearch'
import * as ingest from '../db/fsIngest'
import { applyFsRemovals } from '../fsRemovals'
import type { FsNode } from '../db/fsIngest'

vi.mock('../db/repo', () => ({ People: { findByFsId: vi.fn(), overwriteFrom: vi.fn() } }))
vi.mock('../familysearch', () => ({
  isSignedIn: vi.fn(), syncPersonFromFamilySearch: vi.fn(), syncPersonRelatives: vi.fn(), takeCompared: vi.fn()
}))
vi.mock('../geo', () => ({ geocodePlaces: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../db/audit', () => ({ Audit: { setEnabled: vi.fn() } }))
vi.mock('../fsRemovals', () => ({ applyFsRemovals: vi.fn().mockReturnValue(0), clearFsCollaborationsIfGone: vi.fn() }))
vi.mock('../db/fsIngest', () => ({
  FsIngester: vi.fn(class { ingest = vi.fn() }),
  applyFsAliases: vi.fn(), applyFsCollaborations: vi.fn(), applyFsEvents: vi.fn(),
  applyFsMedia: vi.fn(), applyFsNotes: vi.fn(), applyFsOccupations: vi.fn(),
  applyFsSources: vi.fn(), applyFsGodparents: vi.fn()
}))

const nodes = [
  { t: 'i', fid: 'OTHER', g: 'Other' },
  { t: 'i', fid: 'MAIN', g: 'Updated', s: 'Name', no: ['New note'] },
  { t: 's', sid: 'SOURCE', ti: 'Updated source' },
  { t: 'gp', c: 'MAIN', p: 'NEW' },
  { t: 'c', c: 'MAIN', f: 'NEW', m: null }
] as FsNode[]

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(isSignedIn).mockReturnValue(true)
  vi.mocked(People.findByFsId).mockReturnValue({ id: 'local', fsId: 'MAIN' } as ReturnType<typeof People.findByFsId>)
  vi.mocked(People.overwriteFrom).mockReturnValue(true)
  vi.mocked(syncPersonFromFamilySearch).mockResolvedValue(nodes)
  vi.mocked(syncPersonRelatives).mockResolvedValue({ added: [], nodes: [] })
})

describe('FamilySearch content-only refresh', () => {
  it.each([undefined, { includeRelatives: false }])('refreshes content but never changes the graph with %j', async options => {
    expect(await refreshFsPerson('MAIN', options)).toMatchObject({ found: true, addedRelatives: [] })
    expect(People.findByFsId).toHaveBeenCalledWith('MAIN')
    expect(People.overwriteFrom).toHaveBeenCalledWith('local', expect.objectContaining({ givenName: 'Updated' }))
    expect(ingest.applyFsSources).toHaveBeenCalledWith('local', nodes)
    expect(ingest.applyFsNotes).toHaveBeenCalledWith('local', ['New note'])
    expect(ingest.applyFsMedia).toHaveBeenCalled()
    expect(ingest.applyFsGodparents).not.toHaveBeenCalled()
    expect(syncPersonRelatives).not.toHaveBeenCalled()
    expect(ingest.FsIngester).not.toHaveBeenCalled()
  })
  it('only expands relationships after explicit opt-in', async () => {
    vi.mocked(syncPersonRelatives).mockResolvedValue({ added: [], nodes: [nodes[0]] })
    await refreshFsPerson('MAIN', { includeRelatives: true })
    expect(ingest.applyFsGodparents).toHaveBeenCalledWith(nodes, 'MAIN', 'local')
    expect(syncPersonRelatives).toHaveBeenCalledWith('local', undefined)
    expect(ingest.FsIngester).toHaveBeenCalledOnce()
  })
  it('takes over what was compared instead of downloading it once more', async () => {
    const from = { doc: {}, fam: {}, extras: {} } as unknown as ReturnType<typeof takeCompared>
    vi.mocked(takeCompared).mockReturnValueOnce(from)
    await refreshFsPerson('MAIN', { includeRelatives: true })
    expect(takeCompared).toHaveBeenCalledExactlyOnceWith('MAIN')
    expect(syncPersonFromFamilySearch).toHaveBeenCalledWith({ fid: 'MAIN', from })
    expect(syncPersonRelatives).toHaveBeenCalledWith('local', from)
  })
  it('settles the data deleted on FamilySearch the user ticked', async () => {
    const removals = { remove: ['field:deathPlace'], keep: ['event:Residence|1900||'] }
    vi.mocked(applyFsRemovals).mockReturnValueOnce(1)
    expect(await refreshFsPerson('MAIN', { removals })).toMatchObject({ found: true, removed: 1, updated: 1 })
    expect(applyFsRemovals).toHaveBeenCalledWith('local', nodes[1], expect.anything(), removals)
  })
  it('does not import a missing local person', async () => {
    vi.mocked(People.findByFsId).mockReturnValue(null)
    expect(await refreshFsPerson('MAIN')).toMatchObject({ found: false })
    expect(People.overwriteFrom).not.toHaveBeenCalled()
    expect(ingest.applyFsSources).not.toHaveBeenCalled()
  })
  it('does not refresh another person when the requested record is absent', async () => {
    expect(await refreshFsPerson('ABSENT')).toMatchObject({ found: false })
    expect(People.findByFsId).not.toHaveBeenCalled()
  })
  it('requires a signed-in session', async () => {
    vi.mocked(isSignedIn).mockReturnValue(false)
    expect(await refreshFsPerson('MAIN')).toEqual({ needCreds: true })
    expect(syncPersonFromFamilySearch).not.toHaveBeenCalled()
  })
})
