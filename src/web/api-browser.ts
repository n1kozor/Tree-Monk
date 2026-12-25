import { version } from '../../package.json'
import { parseTreeParts } from '@shared/treeParts'
import type { TreeMonkApi } from '@shared/ipc'
import type { CitationEdit, GedcomImportResult, GeoResult } from '@shared/types'
import { isGedcomEncoding } from '@shared/gedcomEncodings'
import { norm } from '@/lib/nameMatch'
import {
  Aliases,
  AppSettings,
  Attributes,
  Board,
  Boards,
  Citations,
  Collaborations,
  DismissedIssues,
  Documents,
  EventParticipants,
  Events,
  Families,
  Godparents,
  Occupations,
  People,
  PhotoRegions,
  Places,
  ResearchLogs,
  Sources,
  Todos,
  Witnesses,
  FactParticipants
} from '../main/db/repo'
import { buildTree } from '../main/db/tree'
import { buildPedigree, buildPersonDescendants, buildUnionCouple } from '../main/db/pedigree'
import { detectKinship } from '../main/db/kinship'
import { buildAtlasPoints } from '../main/db/atlasData'
import { treeAsJson } from '../main/db/jsonExport'
import { hiddenIssues, restoreHidden, runSanityCheck } from '../main/db/sanity'
import { findRelationshipPath } from '../main/db/relationship'
import { listSavedQueries, removeSavedQuery, runPersonQuery, saveQuery } from '../main/db/query'
import { dismissMerge, mergePeople, scanDuplicates } from '../main/db/duplicates'
import {
  dismissValueGroup,
  skipValues,
  unskipValues,
  listValues,
  mergeValues,
  undoValueMerge,
  valueMergeHistory,
  valueSuggestions,
  valueSummary,
  valueUsage
} from '../main/db/valueNormalize'
import { removeEmptyPeople, removeNamelessStubs } from '../main/db/admin'
import { importGedcomText } from '../main/gedcom/import'
import { decodeGedcom, detectGedcomEncoding, gedcomEncodingSamples } from '../main/gedcom/encoding'
import { exportGedcom } from '../main/gedcom/export'
import { registerHtml } from '../main/site/register'
import { websiteHtml } from '../main/site/website'
import { importCsvText } from '../main/csvImport'
import { takeLastWrittenFile } from './fs-shim'
import { Audit } from '../main/db/audit'
import { exportDbBytes, persistNow, replaceLocalDb } from './connection'
import { wipeAllStorage } from './storage'
import { localVoiceApi, stashVoiceFilesWeb, unstashVoiceFilesWeb } from './voice-web'
import {
  createLinkDocumentWeb,
  documentDataUrlWeb,
  downloadFile,
  importDataUrlWeb,
  openDocumentWeb,
  pickAndImportFiles,
  pickBinaryFile,
  pickTextFile,
  rebuildMediaRegistry,
  setPersonAvatarWeb
} from './media-web'

const WEB_VERSION = `${version} · web`

const WORKSPACE = {
  id: 'local',
  name: 'TreeMonk Web',
  file: 'treemonk.sqlite',
  color: '#0f766e',
  createdAt: '2024-01-01T00:00:00.000Z'
}

let onDesktopOnly: () => void = () => {}
/** What tells the user that something only works in the installed program. */
export function setDesktopOnlyHandler(tell: () => void): void {
  onDesktopOnly = tell
}
async function desktopOnly(): Promise<never> {
  onDesktopOnly()
  throw new Error('TreeMonk Web: only in the installed program')
}
const unsubscribe = (): (() => void) => () => {}

const stamp = (): string => new Date().toISOString().slice(0, 10).replace(/-/g, '')

/** Offers a file for download; its name is all there is to tell afterwards. */
function save(name: string, content: string | Uint8Array, type: string): { path: string } {
  downloadFile(name, content, type)
  return { path: name }
}

/** Reads a whole tree in; that is not logged as thousands of edits. */
async function importGedcom(text: string): Promise<GedcomImportResult> {
  const result = Audit.pause(() => importGedcomText(text))
  await persistNow()
  await rebuildMediaRegistry()
  return result
}

/** Runs a clean-up; an interrupted import has nothing left to go on with then. */
async function cleanUp<T>(run: () => T): Promise<T> {
  const removed = run()
  AppSettings.set('fs_import_pending', null)
  await persistNow()
  return removed
}

/** The source of a citation, as given in the form. */
const sourceOf = (edit: CitationEdit): Parameters<typeof Sources.upsert>[0] => ({
  gedcomId: null,
  title: edit.sourceTitle ?? '',
  author: edit.sourceAuthor ?? null,
  publication: edit.sourcePublication ?? null,
  repositoryId: null,
  text: edit.sourceText ?? null,
  recordDate: edit.recordDate ?? null
})

/** Places of the tree whose coordinates are known. Nothing is asked from a server. */
function findPlaces(query: string): GeoResult[] {
  const words = norm(query)
  return Places.list()
    .flatMap(({ name, lat, lon }) => (lat != null && lon != null && norm(name).includes(words) ? [{ name, lat, lon }] : []))
    .slice(0, 8)
}

/**
 * `window.api` for the browser version (treemonk.eu/webapp): the same repositories
 * and domain code as in the desktop program, on a SQLite database that is saved in
 * the browser's own storage after every change (see connection.ts). What needs the
 * desktop — FamilySearch, plugins, printing, looking places up — says so instead.
 */
export function createBrowserApi(): TreeMonkApi {
  // A picked GEDCOM waiting for the character-set confirmation (two-step import).
  let picked: { token: string; bytes: Uint8Array } | null = null
  return {
    people: {
      list: async () => People.list(),
      get: async (id) => People.get(id),
      create: async (input) => People.create(input),
      update: async (id, input) => People.update(id, input),
      remove: async (id) => {
        const snapshot = People.remove(id)
        // Undo can bring the recordings back for a while (see voice-web.ts).
        if (snapshot?.voiceNotes?.length) await stashVoiceFilesWeb(snapshot.voiceNotes)
        return snapshot
      },
      restore: async (snapshot) =>
        People.restore({ ...snapshot, voiceNotes: await unstashVoiceFilesWeb(snapshot.voiceNotes ?? []) }),
      setAvatar: async (id) => setPersonAvatarWeb(id)
    },
    families: {
      list: async () => Families.list(),
      create: async (input) => Families.create(input),
      update: async (id, input) => Families.update(id, input),
      remove: async (id) => Families.remove(id),
      restore: async (rows) => Families.restore(rows),
      setChildRelation: async (id, childId, side, relation) => Families.setChildRelation(id, childId, side, relation)
    },
    eventParticipants: {
      forEvent: async (eventId) => EventParticipants.forEvent(eventId),
      forPerson: async (personId) => EventParticipants.forPerson(personId),
      set: async (eventId, personId, role) => EventParticipants.set(eventId, personId, role),
      remove: async (eventId, personId) => EventParticipants.remove(eventId, personId)
    },
    witnesses: {
      forOwner: async (type, id) => Witnesses.forOwner(type, id),
      add: async (type, id, personId) => Witnesses.add(type, id, personId),
      remove: async (type, id, personId) => Witnesses.remove(type, id, personId)
    },
    factParticipants: {
      forFact: async (personId, tag) => FactParticipants.forFact(personId, tag),
      add: async (personId, tag, participantId, role) => FactParticipants.add(personId, tag, participantId, role),
      remove: async (personId, tag, participantId) => FactParticipants.remove(personId, tag, participantId)
    },
    attributes: {
      forPerson: async (personId) => Attributes.forPerson(personId),
      create: async (personId, input) => Attributes.create(personId, input),
      update: async (id, input) => Attributes.update(id, input),
      remove: async (id) => Attributes.remove(id)
    },
    documents: {
      list: async () => Documents.list(),
      listForPerson: async (personId) => Documents.listForPerson(personId),
      tagsForPerson: async (personId) => Documents.eventTagsForPerson(personId),
      import: async (personId) => pickAndImportFiles(personId),
      importPaths: async () => [], // a browser never tells where a file is
      importDataUrl: async (dataUrl, personId) => importDataUrlWeb(dataUrl, personId),
      createLink: async (url, title, personId) => createLinkDocumentWeb(url, title, personId),
      update: async (id, input) => Documents.update(id, input),
      remove: async (id) => Documents.remove(id),
      restore: async (snapshot) => Documents.restore(snapshot),
      attach: async (id, personId, eventTag) => Documents.attach(id, personId, eventTag),
      detach: async (id, personId) => Documents.detach(id, personId),
      dataUrl: async (id) => documentDataUrlWeb(id),
      open: async (id) => openDocumentWeb(id)
    },
    regions: {
      forDocument: async (documentId) => PhotoRegions.forDocument(documentId),
      forPerson: async (personId) => PhotoRegions.forPerson(personId),
      create: async (input) => PhotoRegions.create(input),
      update: async (id, patch) => PhotoRegions.update(id, patch),
      remove: async (id) => PhotoRegions.remove(id)
    },
    board: {
      get: async (boardId) => Board.get(boardId),
      saveNode: async (node) => Board.saveNode(node),
      removeNode: async (id) => Board.removeNode(id),
      saveEdge: async (edge) => Board.saveEdge(edge),
      removeEdge: async (id) => Board.removeEdge(id)
    },
    boards: {
      list: async () => Boards.list(),
      create: async (name) => Boards.create(name),
      rename: async (id, name) => Boards.rename(id, name),
      remove: async (id) => Boards.remove(id),
      duplicate: async (id, name) => Boards.duplicate(id, name)
    },
    research: {
      citationsForPerson: async (personId) => Citations.forOwner('person', personId),
      listSources: async () => Sources.list(),
      peopleForSource: async (sourceId) => Citations.peopleForSource(sourceId),
      citedPeople: async () => Citations.citedPeople(),
      addCitation: async (personId, edit) =>
        Citations.create({
          sourceId: Sources.upsert(sourceOf(edit)).id,
          ownerType: 'person',
          ownerId: personId,
          eventTag: edit.eventTag ?? null,
          page: edit.page ?? null,
          quality: edit.quality ?? null,
          note: edit.note ?? null
        }),
      attachSourceToPerson: async (sourceId, personId, eventTag) => Citations.attachSource(sourceId, personId, eventTag),
      detachSourceFromPerson: async (sourceId, personId) => Citations.detachSource(sourceId, personId),
      updateCitation: async (id, edit) => {
        const { sourceTitle: title, sourceAuthor: author, sourcePublication: publication, sourceText: text, recordDate } = edit
        let sourceId = Citations.sourceIdOf(id)
        if ([title, author, publication, text, recordDate].some((value) => value !== undefined)) {
          if (sourceId) Sources.update(sourceId, { title, author, publication, text, recordDate })
          else sourceId = Sources.upsert(sourceOf(edit)).id
        }
        const { eventTag, page, quality, note } = edit
        Citations.update(id, { sourceId: sourceId ?? undefined, eventTag, page, quality, note })
      },
      deleteCitation: async (id) => Citations.remove(id),
      logsForPerson: async (personId) => ResearchLogs.forPerson(personId),
      allLogs: async () => ResearchLogs.all(),
      createLog: async (input) => ResearchLogs.create(input),
      updateLog: async (id, input) => ResearchLogs.update(id, input),
      removeLog: async (id) => ResearchLogs.remove(id)
    },
    aliases: {
      listForPerson: async (personId) => Aliases.forPerson(personId),
      all: async () => Aliases.all(),
      create: async (personId, input) => Aliases.create(personId, input),
      remove: async (id) => Aliases.remove(id)
    },
    occupations: {
      listForPerson: async (personId) => Occupations.forPerson(personId),
      all: async () => Occupations.all(),
      create: async (personId, input) => Occupations.create(personId, input),
      update: async (id, input) => Occupations.update(id, input),
      remove: async (id) => Occupations.remove(id),
      reorder: async (ids) => Occupations.reorder(ids)
    },
    godparents: {
      listForPerson: async (personId) => Godparents.forPerson(personId),
      godchildren: async (personId) => Godparents.godchildrenOf(personId),
      add: async (personId, godparentId) => Godparents.add(personId, godparentId),
      remove: async (personId, godparentId) => Godparents.remove(personId, godparentId)
    },
    todos: {
      all: async () => Todos.all(),
      create: async (input) => Todos.create(input),
      update: async (id, input) => Todos.update(id, input),
      remove: async (id) => Todos.remove(id)
    },
    voice: localVoiceApi(),
    collaborations: {
      listForPerson: async (personId) => Collaborations.forPerson(personId)
    },
    events: {
      forPerson: async (personId) => Events.forPerson(personId),
      forFamily: async (familyId) => Events.forOwner('family', familyId),
      forAllFamilies: async () => Events.forAllFamilies(),
      create: async (personId, input) => Events.create('person', personId, input),
      createForFamily: async (familyId, input) => Events.create('family', familyId, input),
      update: async (id, input) => Events.update(id, input),
      remove: async (id) => Events.remove(id),
      reorder: async (ids) => Events.reorder(ids)
    },
    tree: {
      build: async (rootId, mode) => buildTree(rootId, mode),
      pedigree: async (rootId, rootFamilyId) => buildPedigree(rootId, rootFamilyId),
      unionCouple: async (familyId) => buildUnionCouple(familyId),
      personDescendants: async (personId, familyId) => buildPersonDescendants(personId, familyId),
      kinship: async () => detectKinship(),
      exportImage: desktopOnly
    },
    relationship: {
      find: async (fromId, toId) => findRelationshipPath(fromId, toId)
    },
    atlas: {
      points: async () => buildAtlasPoints()
    },
    geo: {
      search: async (query) => findPlaces(query),
      savePlace: async () => {}, // what is found is in the tree already
      listPlaces: async () =>
        Places.list().map((p) => ({
          name: p.name,
          lat: p.lat,
          lon: p.lon,
          placeType: p.place_type ?? null,
          parentName: p.parent_name ?? null,
          govId: p.gov_id ?? null,
          canonical: p.canonical ?? null
        })),
      setPlaceMeta: async (name, meta) => Places.setMeta(name, meta),
      geocodeAll: desktopOnly,
      onGeocodeProgress: unsubscribe,
      standardizeAll: desktopOnly,
      onStandardizeProgress: unsubscribe
    },
    sanity: {
      check: async () => runSanityCheck(),
      dismiss: async (key) => DismissedIssues.add(key),
      hidden: async () => hiddenIssues(),
      restore: async (kind, key) => restoreHidden(kind, key)
    },
    duplicates: {
      scan: async () => scanDuplicates(),
      merge: async (survivorId, victimId, resolution) => mergePeople(survivorId, victimId, resolution),
      dismiss: async (aId, bId) => dismissMerge(aId, bId)
    },
    values: {
      list: async (kind) => listValues(kind),
      suggestions: async (kind, lang) => valueSuggestions(kind, lang),
      summary: async (lang) => valueSummary(lang),
      usage: async (kind, values) => valueUsage(kind, values),
      merge: async (kind, from, to) => mergeValues(kind, from, to),
      undo: async (id) => undoValueMerge(id),
      history: async () => valueMergeHistory(),
      dismiss: async (kind, key) => dismissValueGroup(kind, key),
      skip: async (kind, values) => skipValues(kind, values),
      unskip: async (kind) => unskipValues(kind)
    },
    query: {
      run: async (query) => runPersonQuery(query),
      listSaved: async () => listSavedQueries(),
      save: async (name, query) => saveQuery(name, query),
      remove: async (id) => removeSavedQuery(id)
    },
    audit: {
      query: async (filter) => Audit.query(filter),
      impact: async (seq) => Audit.impact(seq),
      revert: async (seq) => Audit.revert(seq)
    },
    gedcom: {
      inspect: async () => {
        const file = await pickBinaryFile('.ged,.gedcom')
        if (!file) return null
        const guess = detectGedcomEncoding(file.bytes)
        const token = `ged-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
        picked = { token, bytes: file.bytes }
        return { token, fileName: file.name, ...guess, samples: gedcomEncodingSamples(file.bytes, guess.encoding) }
      },
      inspectSamples: async (token, encoding) =>
        picked?.token === token && isGedcomEncoding(encoding) ? gedcomEncodingSamples(picked.bytes, encoding) : [],
      importInspected: async (token, wanted) => {
        if (picked?.token !== token) return null
        const { bytes } = picked
        picked = null
        const { text, encoding } = decodeGedcom(bytes, isGedcomEncoding(wanted) ? wanted : null)
        return { ...(await importGedcom(text)), encoding }
      },
      discardInspected: async (token) => {
        if (picked?.token === token) picked = null
      },
      export: async (personIds, defaultName, options) => {
        const wanted = (defaultName ?? '').replace(/[\\/]+/g, '').replace(/\.ged$/i, '').trim()
        const name = `${wanted || 'treemonk-export'}.ged`
        const { text, mediaCount } = exportGedcom(name, personIds, options)
        takeLastWrittenFile()
        return { ...save(name, text, 'text/plain;charset=utf-8'), mediaCount }
      }
    },
    csv: {
      import: async () => {
        const text = await pickTextFile('.csv,.txt,.tsv')
        if (text === null) return null
        const result = importCsvText(text)
        await persistNow()
        return result
      }
    },
    site: {
      export: async (lang, personIds) =>
        save('treemonk-site.html', websiteHtml(lang, personIds), 'text/html;charset=utf-8'),
      exportIndexes: async (lang, personIds) =>
        save('treemonk-indexes.html', registerHtml(lang, personIds), 'text/html;charset=utf-8')
    },
    data: {
      exportJson: async () => save(`treemonk-${stamp()}.json`, treeAsJson(), 'application/json'),
      exportDatabase: async () => save(`treemonk-${stamp()}.sqlite`, exportDbBytes(), 'application/x-sqlite3')
    },
    backup: {
      create: async () => save(`treemonk-backup-${stamp()}.sqlite`, exportDbBytes(), 'application/x-sqlite3'),
      restore: async () => {
        const file = await pickBinaryFile('.sqlite,.db,.sqlite3')
        if (!file) return false
        await replaceLocalDb(file.bytes)
        location.reload()
        return true
      }
    },
    db: {
      wipe: async () => {
        await wipeAllStorage()
        location.reload()
      },
      cleanup: async () => cleanUp(removeNamelessStubs),
      removeEmpty: async () => cleanUp(removeEmptyPeople)
    },
    settings: {
      getDefaultRoot: async () => AppSettings.get('default_root_person_id'),
      setDefaultRoot: async (id) => AppSettings.set('default_root_person_id', id),
      getTreeParts: async () => parseTreeParts(AppSettings.get('tree_parts')),
      setTreeParts: async (parts) => AppSettings.set('tree_parts', JSON.stringify(parts))
    },
    app: {
      openExternal: async (url) => {
        window.open(url, '_blank', 'noopener')
      },
      openManual: async () => false,
      setLanguage: async (lang) => AppSettings.set('app_language', lang),
      pathForFile: () => ''
    },
    updates: {
      version: async () => WEB_VERSION,
      check: async () => ({
        current: WEB_VERSION,
        latest: null,
        hasUpdate: false,
        notes: null,
        url: null,
        publishedAt: null,
        assetUrl: null
      }),
      download: async () => {},
      history: async () => []
    },
    supportInvite: {
      status: async () => true,
      markSeen: async () => {}
    },
    media: {
      downloadRemote: async () => ({ done: 0, total: 0, ok: 0, failed: 0 }),
      onDownloadProgress: unsubscribe
    },
    workspaces: {
      list: async () => [WORKSPACE],
      active: async () => WORKSPACE,
      freshBootstrap: async () => false,
      create: desktopOnly,
      switch: desktopOnly,
      rename: desktopOnly,
      remove: desktopOnly
    },
    apiServer: {
      getConfig: async () => ({ enabled: false, port: 27007, token: '', allowWrites: false }),
      setConfig: desktopOnly,
      regenerateToken: desktopOnly,
      status: async () => ({ running: false, port: 27007, error: null }),
      onExternalChange: unsubscribe
    },
    plugins: {
      list: async () => [],
      install: desktopOnly,
      remove: desktopOnly,
      setEnabled: desktopOnly,
      panel: async () => null
    },
    dashboard: {
      exportPdf: desktopOnly
    },
    templates: {
      exportPdf: desktopOnly,
      exportPng: desktopOnly,
      print: desktopOnly
    },
    // Not configured: nothing of FamilySearch is shown, so nothing of this is called.
    familysearch: {
      configured: async () => false,
      login: async () => ({ ok: false }),
      signedIn: async () => false,
      signOut: async () => {},
      import: desktopOnly,
      search: desktopOnly,
      preview: desktopOnly,
      syncPerson: async () => ({ needCreds: true as const }),
      syncPreview: async () => ({ error: 'DESKTOP_ONLY' }),
      listTrees: async () => [],
      lookupPerson: async () => ({ found: false }),
      normalizeDate: async () => null,
      throttleProbe: desktopOnly,
      getSettings: async () => null,
      onStatus: unsubscribe,
      onNode: unsubscribe,
      onRootSet: unsubscribe,
      cancel: async () => {},
      pending: async () => false
    }
  }
}
