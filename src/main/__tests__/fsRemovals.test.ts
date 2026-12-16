import { beforeEach, describe, expect, it, vi } from 'vitest'
import initSqlJs from 'sql.js'
import { WasmDatabase } from '../../web/sqlite-adapter'
import { SCHEMA_SQL } from '../db/schema'
import { applyMigrations } from '../db/migrations'
import type { FsNode } from '../db/fsIngest'

// FamilySearch deletions on an in-memory sql.js copy of the real schema.
let db: WasmDatabase
vi.mock('../db/connection', () => ({ getDb: () => db, mediaDir: () => '/media' }))

const { FsIngester } = await import('../db/fsIngest')
const { detectFsRemovals, applyFsRemovals } = await import('../fsRemovals')
const { People, Aliases, Occupations, Documents } = await import('../db/repo')

type PersonNode = Extract<FsNode, { t: 'i' }>
const PHOTO = 'https://familysearch.org/photo/artifacts/111/thumb200s.jpg'
const SCAN = 'https://familysearch.org/photo/artifacts/222/dist.jpg'

function fsPerson(over: Partial<PersonNode> = {}): PersonNode {
  return {
    t: 'i',
    fid: 'LZ1-ABC',
    g: 'Anna',
    s: 'Kovács',
    x: 'F',
    bd: '1880',
    bp: 'Eger',
    dd: '1950',
    dp: 'Recsk',
    re: 'római katolikus',
    alt: [{ g: 'Anni', s: 'Kovács' }],
    oc: [{ title: 'Varrónő', date: null, place: null }],
    ev: [
      { type: 'Residence', date: '1900', place: 'Eger', value: null },
      { type: 'MilitaryService', date: '1914', place: null, value: null }
    ],
    no: ['Életrajz: Egerben élt.'],
    media: [{ u: PHOTO, t: null, p: 1 }, { u: SCAN, t: 'Anyakönyv' }],
    ...over
  }
}
const source = (sid: string, ti: string): FsNode => ({ t: 's', p: 'LZ1-ABC', sid, ti, au: null, pu: null, pg: null })

/** Import like the bulk importer does; returns the local person id. */
function importPerson(node: PersonNode, sources: FsNode[] = []): string {
  const ing = new FsIngester()
  ing.ingest(node)
  for (const s of sources) ing.ingest(s)
  return People.findByFsId(node.fid)!.id
}

const kinds = (xs: { kind: string; label: string | null }[]): string[] =>
  xs.map((x) => `${x.kind}${x.label ? `:${x.label}` : ''}`).sort()

beforeEach(async () => {
  const SQL = await initSqlJs()
  db = new WasmDatabase(new SQL.Database())
  db.exec(SCHEMA_SQL)
  applyMigrations(db as unknown as Parameters<typeof applyMigrations>[0])
  db.exec('PRAGMA foreign_keys = ON')
})

describe('FamilySearch deletions', () => {
  it('finds what FamilySearch deleted — and leaves local work alone', () => {
    const id = importPerson(fsPerson(), [source('S1', 'Születési anyakönyv'), source('S2', 'Népszámlálás')])
    // The user's own local work: a burial place FamilySearch never had, and an
    // edited religion (FamilySearch's value was different).
    People.update(id, { burialPlace: 'Mátraballa', religion: 'református' })

    // On FamilySearch now: death place, religion, alias, occupation, the
    // military event, the note, source S2 and the scan are all gone.
    const now = fsPerson({ dp: null, re: null, alt: [], oc: [], ev: [{ type: 'Residence', date: '1900', place: 'Eger', value: null }] })
    const removed = detectFsRemovals(People.get(id)!, now, {
      notes: [],
      media: [{ u: PHOTO }],
      sources: [source('S1', 'Születési anyakönyv')]
    })
    expect(kinds(removed)).toEqual(
      ['alias', 'event:MilitaryService', 'field:deathPlace', 'media', 'note', 'occupation', 'source'].sort()
    )
    // The religion was edited locally → not offered; the burial place is local.
    expect(removed.some((r) => r.label === 'religion' || r.label === 'burialPlace')).toBe(false)
    expect(removed.find((r) => r.kind === 'source')?.text).toBe('Népszámlálás')
  })

  it('never reads a failed download as "deleted"', () => {
    const id = importPerson(fsPerson(), [source('S1', 'Születési anyakönyv')])
    const removed = detectFsRemovals(People.get(id)!, fsPerson(), { notes: null, media: null, sources: null })
    expect(removed).toEqual([])
  })

  it('removes the ticked items, keeps the rest, and does not offer them again', () => {
    const id = importPerson(fsPerson(), [source('S1', 'Születési anyakönyv'), source('S2', 'Népszámlálás')])
    const now = fsPerson({ dp: null, alt: [], oc: [], ev: [{ type: 'Residence', date: '1900', place: 'Eger', value: null }] })
    const extras = { notes: [], media: [{ u: PHOTO }], sources: [source('S1', 'Születési anyakönyv')] }
    const found = detectFsRemovals(People.get(id)!, now, extras)
    const keep = found.filter((r) => r.kind === 'occupation').map((r) => r.key)
    const remove = found.filter((r) => r.kind !== 'occupation').map((r) => r.key)

    expect(applyFsRemovals(id, now, extras, { remove, keep })).toBe(remove.length)
    const p = People.get(id)!
    expect(p.deathPlace).toBeNull()
    expect(p.birthPlace).toBe('Eger')
    expect(p.notes ?? '').not.toContain('Egerben élt')
    expect(Aliases.forPerson(id)).toEqual([])
    expect(Occupations.forPerson(id).map((o) => o.title)).toEqual(['Varrónő']) // kept
    expect(Documents.listForPerson(id).map((d) => d.title)).not.toContain('Anyakönyv')
    expect(db.prepare("SELECT type FROM events WHERE owner_id = ?").all(id)).toEqual([{ type: 'Residence' }])
    const cited = db
      .prepare("SELECT s.gedcom_id AS sid FROM citations c JOIN sources s ON s.id = c.source_id WHERE c.owner_id = ?")
      .all(id)
    expect(cited).toEqual([{ sid: 'S1' }])

    // Next look: nothing left to offer (the kept occupation included).
    expect(detectFsRemovals(People.get(id)!, now, extras)).toEqual([])
  })

  it('catches deleted or edited facts even without a snapshot', () => {
    const id = importPerson(fsPerson())
    db.prepare('DELETE FROM fs_snapshots').run()
    // FamilySearch edited the residence date; the military fact was edited
    // LOCALLY, so it is the user's version now.
    db.prepare("UPDATE events SET place = 'Budapest' WHERE owner_id = ? AND type = 'MilitaryService'").run(id)
    const now = fsPerson({ ev: [{ type: 'Residence', date: '1901', place: 'Eger', value: null }] })
    const removed = detectFsRemovals(People.get(id)!, now, { notes: null, media: null, sources: null })
    expect(kinds(removed)).toEqual(['event:Residence'])
    expect(removed[0].text).toBe('1900 · Eger')
    // That first look stored a baseline: a later deletion is caught.
    const later = fsPerson({ dp: null, ev: now.ev })
    expect(kinds(detectFsRemovals(People.get(id)!, later, { notes: null, media: null, sources: null }))).toEqual([
      'event:Residence',
      'field:deathPlace'
    ])
  })

  it('a replaced portrait becomes the profile photo again', () => {
    const id = importPerson(fsPerson())
    expect(People.get(id)!.profilePhotoId).not.toBeNull()
    const now = fsPerson({ media: [{ u: SCAN, t: 'Anyakönyv' }] })
    const extras = { notes: ['Életrajz: Egerben élt.'], media: now.media!, sources: [] }
    const removed = detectFsRemovals(People.get(id)!, now, extras)
    expect(kinds(removed)).toEqual(['media'])
    applyFsRemovals(id, now, extras, { remove: removed.map((r) => r.key) })
    expect(People.get(id)!.profilePhotoId).toBeNull()
  })

  it('ignores a snapshot of another FamilySearch record', () => {
    const id = importPerson(fsPerson())
    People.update(id, { fsId: 'LZ9-OTHER' })
    const other = fsPerson({ fid: 'LZ9-OTHER', dp: null, alt: [], oc: [] })
    expect(detectFsRemovals(People.get(id)!, other, { notes: null, media: null, sources: null })).toEqual([])
  })
})
