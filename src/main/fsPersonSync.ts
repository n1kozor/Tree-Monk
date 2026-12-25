import { People } from './db/repo'
import { isSignedIn, syncPersonFromFamilySearch, syncPersonRelatives, takeCompared } from './familysearch'
import { FsIngester, applyFsAliases, applyFsCollaborations, applyFsEvents, applyFsMedia, applyFsNotes, applyFsOccupations, applyFsSources, applyFsGodparents } from './db/fsIngest'
import { Audit } from './db/audit'
import { geocodePlaces } from './geo'
import { applyFsRemovals, clearFsCollaborationsIfGone } from './fsRemovals'

/** Refresh local content; expanding the family graph always requires explicit opt-in.
 *  `removals` settles the data deleted on FamilySearch that the preview listed:
 *  `remove` goes here too, `keep` stays as local data. */
export async function refreshFsPerson(
  fid: string,
  options?: { includeRelatives?: boolean; removals?: { remove?: string[]; keep?: string[] } }
) {

      // Requires a browser sign-in (OAuth token). If not signed in, ask the
      // renderer to prompt sign-in.
      if (!isSignedIn()) return { needCreds: true as const }
      const from = takeCompared(fid)
      const nodes = await syncPersonFromFamilySearch({ fid, from })
      const node = nodes.find((n) => n.t === 'i' && n.fid === fid)
      if (!node || node.t !== 'i') return { found: false, updated: 0 }
    const existing = People.findByFsId(node.fid)
    if (!existing) return { found: false, updated: 0 }
    // FIRST the deletions (before the additive steps below, so e.g. a portrait
    // replaced on FamilySearch can become the new profile photo), then the
    // snapshot of what FamilySearch holds now.
    const xo = node.xo
    const removed = applyFsRemovals(
      existing.id,
      node,
      {
        notes: xo?.notes ? (node.no ?? []) : null,
        media: xo?.media ? (node.media ?? []) : null,
        sources: xo?.sources ? nodes.filter((n) => n.t === 's' && n.p === fid) : null
      },
      options?.removals
    )
    // Explicit per-person sync → FamilySearch wins for every field it provides.
    const changed = People.overwriteFrom(existing.id, {
      givenName: node.g,
      surname: node.s,
      sex: node.x,
      fsId: node.fid,
      birthDate: node.bd,
      birthPlace: node.bp,
      deathDate: node.dd,
      deathPlace: node.dp,
      deceased: !!node.dc || !!node.dd,
      christeningDate: node.cd ?? null,
      christeningPlace: node.cp ?? null,
      burialDate: node.bud ?? null,
      burialPlace: node.bup ?? null,
      religion: node.re ?? null,
      birthNote: node.bn ?? null,
      deathNote: node.dn ?? null,
      christeningNote: node.cn ?? null,
      burialNote: node.un ?? null
    })
    // Same enrichment as the bulk import: name variations, photos & profile photo,
    // occupations, life events and notes (all additive / deduped — local edits kept).
    applyFsAliases(existing.id, node.alt)
    applyFsMedia(existing.id, node.media)
    applyFsOccupations(existing.id, node.oc)
    applyFsEvents(existing.id, node.ev)
    applyFsNotes(existing.id, node.no)
    applyFsSources(existing.id, nodes)
    // Relationship changes require an explicit opt-in, including godparents
    // embedded in the person response. Data-only refresh preserves the graph.
    if (options?.includeRelatives === true) applyFsGodparents(nodes, node.fid, existing.id)
    applyFsCollaborations(existing.id, node.di)
    clearFsCollaborationsIfGone(existing.id, !!xo?.di, node.di)
    // NEW relatives on FamilySearch (spouse/child/parent/godparent) → pull them
    // in complete (record + portrait + notes + sources) and wire the families.
    let addedRelatives: { fid: string; name: string; kind: string }[] = []
    if (options?.includeRelatives === true) try {
      const rel = await syncPersonRelatives(existing.id, from)
      if (rel.nodes.length) {
        Audit.setEnabled(false)
        try {
          const ing = new FsIngester()
          for (const rn of rel.nodes) ing.ingest(rn)
        } finally {
          Audit.setEnabled(true)
        }
      }
      addedRelatives = rel.added
    } catch {
      /* relative sync is best-effort */
    }
    // Geocode any new places this sync brought in (background, best-effort).
    void geocodePlaces(() => undefined).catch(() => undefined)
    return { found: true, updated: changed || removed > 0 ? 1 : 0, addedRelatives, removed }
}
