import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Page, PageHeader } from '@/components/layout/Page'
import { API_EXAMPLES, PLUGIN_LLM_SPEC } from '@/lib/pluginLlmSpec'
import type { AppLanguage } from '@shared/types'
import { isAppLanguage } from '@shared/languages'

/**
 * In-app technical guide for plugin AUTHORS (sidebar → Plugins → Build a
 * plugin). The prose lives here per language (hu/en/de/fr, following the app
 * language); code samples are language-neutral. PLUGINS.md in the repo is the
 * same material for people reading on GitHub.
 */

interface Section {
  title: string
  paras?: string[]
  code?: string
  table?: { head: [string, string]; rows: [string, string][] }
  list?: string[]
  /** Renders the full endpoint reference (shared rows, localized text). */
  apiRef?: boolean
}

/** Every local-API route — the descriptions are localized, the rest shared. */
// Descriptions fall back to English for languages without a dedicated dev-guide
// translation (the guide targets developers; `en` is always present).
const API_ROWS: { m: string; p: string; scope: string; d: Partial<Record<AppLanguage, string>> & { en: string } }[] = [
  { m: 'GET', p: '/api/v1/stats', scope: 'read', d: { hu: 'Fa-statisztika (fő, család, helyek, legkorábbi/legkésőbbi születési év)', en: 'Tree statistics (people, families, places, earliest/latest birth year)', de: 'Baum-Statistik (Personen, Familien, Orte, frühestes/spätestes Geburtsjahr)', fr: 'Statistiques de l’arbre (personnes, familles, lieux, année de naissance la plus ancienne/récente)' } },
  { m: 'GET', p: '/api/v1/people?q&limit&offset', scope: 'read', d: { hu: 'Személyek listázása/keresése → { total, offset, items } (limit ≤ 500)', en: 'List/search people → { total, offset, items } (limit ≤ 500)', de: 'Personen listen/suchen → { total, offset, items } (limit ≤ 500)', fr: 'Lister/rechercher des personnes → { total, offset, items } (limit ≤ 500)' } },
  { m: 'GET', p: '/api/v1/people/{id}', scope: 'read', d: { hu: 'Személy-részletek → { person, parentsFamily, unions, events }', en: 'Person detail → { person, parentsFamily, unions, events }', de: 'Personendetails → { person, parentsFamily, unions, events }', fr: 'Détails d’une personne → { person, parentsFamily, unions, events }' } },
  { m: 'GET', p: '/api/v1/people/{id}/events', scope: 'read', d: { hu: 'Egy személy életeseményei (lakhelyek, tények…)', en: "A person's life events (residences, facts…)", de: 'Lebensereignisse einer Person (Wohnorte, Fakten…)', fr: 'Événements de la vie d’une personne (résidences, faits…)' } },
  { m: 'GET', p: '/api/v1/families?limit&offset', scope: 'read', d: { hu: 'Családok lapozva → { total, offset, items } (limit ≤ 1000, alap 200)', en: 'Families, paged → { total, offset, items } (limit ≤ 1000, default 200)', de: 'Familien, seitenweise → { total, offset, items } (limit ≤ 1000, Standard 200)', fr: 'Familles paginées → { total, offset, items } (limite ≤ 1000, 200 par défaut)' } },
  { m: 'GET', p: '/api/v1/families/{id}', scope: 'read', d: { hu: 'Egy család részletei', en: 'One family', de: 'Eine Familie', fr: 'Détails d’une famille' } },
  { m: 'GET', p: '/api/v1/people/{id}/documents', scope: 'read', d: { hu: 'Egy személy dokumentumainak metaadatai', en: "A person's document metadata", de: 'Dokument-Metadaten einer Person', fr: 'Métadonnées des documents d’une personne' } },
  { m: 'GET', p: '/api/v1/people/{id}/citations', scope: 'read', d: { hu: 'Egy személy forráshivatkozásai (forráscím/szerző/szöveg, esemény-tag, minőség)', en: "A person's source citations (source title/author/text, event tag, quality)", de: 'Quellenzitate einer Person (Titel/Autor/Text, Ereignis-Tag, Qualität)', fr: 'Citations des sources d’une personne (titre/auteur/texte, tag d’événement, qualité)' } },
  { m: 'GET', p: '/api/v1/people/{id}/occupations', scope: 'read', d: { hu: 'Egy személy foglalkozásai (időszakkal)', en: "A person's occupations (time-scoped)", de: 'Berufe einer Person (mit Zeitraum)', fr: 'Professions d’une personne (avec période)' } },
  { m: 'GET', p: '/api/v1/occupations', scope: 'read', d: { hu: 'Minden foglalkozás, minden személytől', en: 'Every occupation of every person', de: 'Alle Berufe aller Personen', fr: 'Toutes les professions de toutes les personnes' } },
  { m: 'GET', p: '/api/v1/people/{id}/aliases', scope: 'read', d: { hu: 'Névváltozatok / álnevek', en: 'Name variants / AKA aliases', de: 'Namensvarianten / Aliasnamen', fr: 'Variantes du nom / alias' } },
  { m: 'GET', p: '/api/v1/aliases', scope: 'read', d: { hu: 'Minden névváltozat', en: 'Every alias', de: 'Alle Namensvarianten', fr: 'Toutes les variantes de nom' } },
  { m: 'GET', p: '/api/v1/people/{id}/godparents', scope: 'read', d: { hu: 'Keresztszülő-idk + kiknek keresztszülője → { godparentIds, godchildIds }', en: 'Godparent ids + godchildren → { godparentIds, godchildIds }', de: 'Paten-Ids + Patenkinder → { godparentIds, godchildIds }', fr: 'Identifiants des parrains/marraines et filleuls → { godparentIds, godchildIds }' } },
  { m: 'GET', p: '/api/v1/people/{id}/notes', scope: 'read', d: { hu: 'Szabadszöveges jegyzetek', en: 'Free-text notes', de: 'Freitext-Notizen', fr: 'Notes en texte libre' } },
  { m: 'GET', p: '/api/v1/people/{id}/research-logs', scope: 'read', d: { hu: 'Kutatási napló bejegyzései a személyhez', en: 'Research log entries for the person', de: 'Recherche-Protokolleinträge zur Person', fr: 'Entrées du journal de recherche de la personne' } },
  { m: 'GET', p: '/api/v1/research-logs', scope: 'read', d: { hu: 'Minden kutatási bejegyzés (általánosak is)', en: 'Every research log entry (incl. general ones)', de: 'Alle Recherche-Einträge (auch allgemeine)', fr: 'Toutes les entrées du journal de recherche (y compris les générales)' } },
  { m: 'GET', p: '/api/v1/people/{id}/collaborations', scope: 'read', d: { hu: 'FamilySearch-együttműködések (csak olvasható)', en: 'FamilySearch collaborations (read-only)', de: 'FamilySearch-Kollaborationen (nur lesend)', fr: 'Collaborations FamilySearch (lecture seule)' } },
  { m: 'GET', p: '/api/v1/places', scope: 'read', d: { hu: 'Geokódolt helynevek (név, koordináták)', en: 'Geocoded places (name, coordinates)', de: 'Geokodierte Orte (Name, Koordinaten)', fr: 'Lieux géocodés (nom, coordonnées)' } },
  { m: 'GET', p: '/api/v1/pedigree?rootId', scope: 'read', d: { hu: 'Pedigré-fa (házaspár-csomópontok, gyerekekkel)', en: 'Pedigree tree (couple nodes with children)', de: 'Ahnentafel (Paar-Knoten mit Kindern)', fr: 'Arbre généalogique (nœuds de couple avec enfants)' } },
  { m: 'GET', p: '/api/v1/atlas/points', scope: 'read', d: { hu: 'Minden geokódolt életesemény (térképpontok)', en: 'Every geocoded life event (map points)', de: 'Jedes geokodierte Lebensereignis (Kartenpunkte)', fr: 'Tous les événements de vie géocodés (points cartographiques)' } },
  { m: 'GET', p: '/api/v1/export/gedcom', scope: 'read', d: { hu: 'Teljes GEDCOM 5.5.1 export → { gedcom }', en: 'Full GEDCOM 5.5.1 export → { gedcom }', de: 'Voller GEDCOM-5.5.1-Export → { gedcom }', fr: 'Export GEDCOM 5.5.1 complet → { gedcom }' } },
  { m: 'POST', p: '/api/v1/people', scope: 'write', d: { hu: 'Személy létrehozása (PersonInput) → Person', en: 'Create a person (PersonInput) → Person', de: 'Person anlegen (PersonInput) → Person', fr: 'Créer une personne (PersonInput) → Person' } },
  { m: 'PATCH', p: '/api/v1/people/{id}', scope: 'write', d: { hu: 'Személy mezőinek módosítása (részleges PersonInput)', en: 'Update person fields (partial PersonInput)', de: 'Personenfelder ändern (teilweises PersonInput)', fr: 'Modifier les champs d’une personne (PersonInput partiel)' } },
  { m: 'DELETE', p: '/api/v1/people/{id}', scope: 'write', d: { hu: 'Személy törlése', en: 'Delete a person', de: 'Person löschen', fr: 'Supprimer une personne' } },
  { m: 'POST', p: '/api/v1/people/{id}/events', scope: 'write', d: { hu: 'Életesemény hozzáadása (EventInput)', en: 'Add a life event (EventInput)', de: 'Lebensereignis hinzufügen (EventInput)', fr: 'Ajouter un événement de vie (EventInput)' } },
  { m: 'DELETE', p: '/api/v1/events/{id}', scope: 'write', d: { hu: 'Életesemény törlése', en: 'Delete a life event', de: 'Lebensereignis löschen', fr: 'Supprimer un événement de vie' } },
  { m: 'POST', p: '/api/v1/families', scope: 'write', d: { hu: 'Család létrehozása (FamilyInput) → Family', en: 'Create a family (FamilyInput) → Family', de: 'Familie anlegen (FamilyInput) → Family', fr: 'Créer une famille (FamilyInput) → Family' } },
  { m: 'PATCH', p: '/api/v1/families/{id}', scope: 'write', d: { hu: 'Család módosítása (childIds a teljes listát cseréli!)', en: 'Update a family (childIds replaces the whole list!)', de: 'Familie ändern (childIds ersetzt die ganze Liste!)', fr: 'Modifier une famille (childIds remplace toute la liste !)' } },
  { m: 'DELETE', p: '/api/v1/families/{id}', scope: 'write', d: { hu: 'Család törlése', en: 'Delete a family', de: 'Familie löschen', fr: 'Supprimer une famille' } },
  { m: 'GET', p: '/api/v1/sources?q', scope: 'read', d: { hu: 'Források listázása/keresése', en: 'List / search sources', de: 'Quellen listen/suchen' } },
  { m: 'POST', p: '/api/v1/sources', scope: 'write', d: { hu: 'Forrás létrehozása/frissítése — az externalId idempotenssé teszi', en: 'Create/update a source — "externalId" makes it idempotent', de: 'Quelle anlegen/aktualisieren — "externalId" macht es idempotent' } },
  { m: 'GET', p: '/api/v1/repositories', scope: 'read', d: { hu: 'Adattárak (levéltárak) listázása', en: 'List repositories (archives)', de: 'Archive listen' } },
  { m: 'POST', p: '/api/v1/repositories', scope: 'write', d: { hu: 'Adattár létrehozása/frissítése (externalId-dedup)', en: 'Create/update a repository (externalId dedup)', de: 'Archiv anlegen/aktualisieren (externalId-Dedup)' } },
  { m: 'POST', p: '/api/v1/people/{id}/citations', scope: 'write', d: { hu: 'Hivatkozás személyre — sourceId, eventTag, oldal, minőség, jegyzet', en: 'Add a citation to a person — sourceId, eventTag, page, quality, note', de: 'Zitat an Person anhängen — sourceId, eventTag, Seite, Qualität, Notiz' } },
  { m: 'GET', p: '/api/v1/families/{id}/citations', scope: 'read', d: { hu: 'Család forráshivatkozásai', en: 'Source citations of a family', de: 'Quellenzitate einer Familie' } },
  { m: 'POST', p: '/api/v1/families/{id}/citations', scope: 'write', d: { hu: 'Hivatkozás családra (jellemzően MARR)', en: 'Add a citation to a family (usually MARR)', de: 'Zitat an Familie anhängen (meist MARR)' } },
  { m: 'GET', p: '/api/v1/families/{id}/events', scope: 'read', d: { hu: 'Család (pár) eseményei', en: 'Family (union) events', de: 'Familien-Ereignisse (Paar)' } },
  { m: 'POST', p: '/api/v1/families/{id}/events', scope: 'write', d: { hu: 'Család-esemény hozzáadása (a házasság a párhoz tartozik)', en: 'Add a family event (a marriage belongs to the couple)', de: 'Familien-Ereignis hinzufügen (die Trauung gehört zum Paar)' } },
  { m: 'POST', p: '/api/v1/batch', scope: 'write', d: { hu: 'Max. 100 művelet EGY atomi tranzakcióban — a későbbiek "$ref"-fel hivatkoznak a korábbiak eredményére', en: 'Up to 100 operations in ONE atomic transaction — later ops reference earlier results via "$ref"', de: 'Bis zu 100 Operationen in EINER atomaren Transaktion — spätere referenzieren frühere per "$ref"' } },
  { m: 'GET', p: '/api/v1/documents/{id}/file', scope: 'documents', d: { hu: 'Nyers dokumentumfájl (kép/PDF bájtok; 409 = még nincs letöltve, 410 = hiányzik)', en: 'Raw document file (image/PDF bytes; 409 = not downloaded yet, 410 = missing)', de: 'Rohe Dokumentdatei (Bild/PDF-Bytes; 409 = noch nicht geladen, 410 = fehlt)', fr: 'Fichier de document brut (octets image/PDF ; 409 = pas encore téléchargé, 410 = introuvable)' } }
]

const SHAPES_CODE = `Person {
  id, givenName, surname, sex: 'M'|'F'|'U',
  birthDate, birthPlace, deathDate, deathPlace,   // string | null
  deceased: boolean, illegitimate: boolean,
  christeningDate, christeningPlace, burialDate, burialPlace,
  religion, notes                                  // string | null
}
PersonInput = a subset of the fields above (no id)

Family {
  id, husbandId, wifeId,                           // ids | null
  marriageDate, marriagePlace,                     // string | null
  marriageOrder,                                   // number | null (1., 2., …)
  notes, childIds: string[]
}

EventRecord {
  id, ownerType: 'person'|'family', ownerId,
  type,                                            // 'residence' | free-form
  date, endDate, place, value, note                // string | null
}
EventInput = { type?, date?, endDate?, place?, value?, note? }

DocumentMeta {
  id, title, kind: 'photo'|'certificate'|'census'|'letter'|'map'|'newspaper'|'other',
  mimeType, date, description, personIds: string[]
}

AtlasPoint {
  kind, personId, personName, sex,
  year, endYear,                                   // number | null
  date, place, lat, lon, detail
}

CitationDetail {
  id, sourceId, ownerType: 'person'|'family', ownerId,
  eventTag,                                        // e.g. 'BIRT', 'DEAT' | null
  page, quality, note,                             // string | null
  sourceTitle, sourceAuthor, sourcePublication,
  sourceText,                                      // transcription | null
  repositoryName, recordDate                       // string | null
}

Occupation { id, personId, title, startDate, endDate, note }
Alias      { id, personId, givenName, surname, kind, note }
NoteRecord { id, gedcomId, text }

ResearchLog {
  id, personId,                                    // personId null = general
  date, title, repository, sourceDesc, dateRange,
  result,                                          // e.g. 'found'|'not-found'|…
  detail, createdAt
}

Collaboration { id, personId, title, body, createdAt }  // read-only (FamilySearch)`

const MANIFEST_CODE = `{
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "author": "you",
  "description": {
    "hu": "Rövid leírás magyarul.",
    "en": "A short description in English.",
    "de": "Eine kurze Beschreibung auf Deutsch.",
    "fr": "Une courte description en français."
  },
  "icon": "icon.svg",
  "permissions": ["read"],
  "menu": [
    {
      "id": "main",
      "title": { "hu": "Saját nézet", "en": "My view", "de": "Meine Ansicht", "fr": "Ma vue" },
      "entry": "index.html"
    }
  ]
}`

const HTML_CODE = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="tmplugin://sdk/treemonk.css" />
    <script src="tmplugin://sdk/treemonk.js"></script>
  </head>
  <body>
    <h1 id="title"></h1>
    <div id="out" class="tm-state">…</div>
    <script>
      document.getElementById('title').textContent =
        TM.t({ hu: 'Helló', en: 'Hello', de: 'Hallo', fr: 'Bonjour' })

      TM.fetch('/api/v1/stats').then((s) => {
        document.getElementById('out').textContent =
          TM.t({ hu: 'Személyek', en: 'People', de: 'Personen', fr: 'Personnes' }) + ': ' + s.people
      })
    </script>
  </body>
</html>`

const GUIDES: Partial<Record<AppLanguage, { title: string; intro: string; sections: Section[] }>> & { en: { title: string; intro: string; sections: Section[] } } = {
  hu: {
    title: 'Bővítmény készítése',
    intro:
      'Egy TreeMonk-bővítmény egy elszigetelt web-panel: egy mappa manifest.json-nal és egy HTML-fájllal, zipbe csomagolva. Nem kell hozzá build-rendszer, npm vagy keretrendszer. A csomagban lévő longevity-top példa teljes, kommentelt sablon.',
    sections: [
      {
        title: '1 · A homokozó — mit tud és mit nem tud egy bővítmény',
        paras: [
          'A panel sandboxolt iframe-ben fut: nincs Node, nincs Electron API. A tartalombiztonsági szabálya (CSP) kizárólag a http://127.0.0.1 felé enged hálózatot — az adatok fizikailag nem küldhetők ki az internetre.',
          'Minden API-hívást a bővítmény SAJÁT tokenje hitelesít, ami csak a manifestben kért jogosultságokra érvényes. A user a bekapcsoláskor hagyja jóvá ezeket, és a kikapcsolással bármikor visszavonja.'
        ]
      },
      {
        title: '2 · Fájlszerkezet és manifest.json',
        paras: [
          'my-plugin/ → manifest.json + index.html (+ icon.svg). A manifest minden mezőjét a telepítő ellenőrzi — a leírásnak és minden menücímnek mindhárom nyelven (hu/en/de) kötelező megadva lennie, különben a zip elutasításra kerül.',
          'Az id kisbetű/szám/kötőjel (2–64 karakter); az „sdk” foglalt. A permissions lehetséges értékei: read, write, documents. Az icon egy Lucide-stílusú SVG a csomagban (24×24 viewBox, fill="none", stroke="#000", stroke-width 2) — az app currentColor-maszkként rajzolja ki, így pontosan úgy színeződik, mint a beépített ikonok. Emoji is megengedett.'
        ],
        code: MANIFEST_CODE
      },
      {
        title: '3 · Indulási paraméterek (URL-hash)',
        paras: ['A belépő HTML mindent az URL-hashben kap:'],
        table: {
          head: ['Paraméter', 'Jelentés'],
          rows: [
            ['api', 'http://127.0.0.1:<port> — a helyi API címe'],
            ['token', 'A bővítmény saját, szűkített Bearer-tokenje'],
            ['lang', 'hu | en | de | fr — az app nyelve'],
            ['theme', 'light | dark — az app témája']
          ]
        }
      },
      {
        title: '4 · A hivatalos SDK (kötelező jellegű)',
        paras: [
          'Mindkét fájlt maga az app szolgálja ki a foglalt sdk hostról, offline is. A treemonk.js beolvassa a hash-paramétereket, beállítja a <html data-theme> attribútumot, és a TM segédet adja: TM.t({hu,en,de,fr}) a nyelvhez, TM.fetch(útvonal) az API-hoz (auth + JSON kezelve), TM.api / TM.token / TM.lang / TM.theme.',
          'A treemonk.css a TreeMonk kinézetét adja: .tm-card, .tm-row, .tm-badge, .tm-btn, .tm-btn-primary, .tm-input, .tm-table, .tm-sub, .tm-muted, .tm-state. Saját CSS-hez a változókat használd: --tm-fg, --tm-muted, --tm-card, --tm-card-solid, --tm-border, --tm-accent, --tm-accent-soft, --tm-danger, --tm-radius. SOHA ne égess be szöveg- vagy háttérszínt — ettől automatikus a sötét mód.',
          'Nyelv- vagy témaváltáskor az app újratölti a panelt — futásidejű váltást nem kell kezelned.'
        ],
        code: HTML_CODE
      },
      {
        title: '5 · Jogosultságok és az API',
        table: {
          head: ['Jogosultság', 'Mire jogosít'],
          rows: [
            ['read', 'Minden GET: személyek (lista/keresés/részletek), családok, életesemények, pedigré, térképpontok, helyek, statisztika, GEDCOM-export'],
            ['write', 'POST/PATCH/DELETE: személy/család/életesemény létrehozás, módosítás, törlés — a UI-val azonos rétegen át (előzménynapló + visszavonás jár hozzá)'],
            ['documents', 'Nyers dokumentumfájlok (/api/v1/documents/{id}/file) — fotók, szkennelt iratok']
          ]
        },
        paras: [
          'Az API öndokumentáló: futó szerver mellett a http://127.0.0.1:<port>/docs cím többnyelvű leírást ad, az /api/v1/openapi.json gépi sémát. Csak azt a jogosultságot kérd, amit tényleg használsz — a user a címkéket látja bekapcsolás előtt.'
        ]
      },
      {
        title: '6 · Csomagolás, telepítés, fejlesztés',
        paras: [
          'A mappa TARTALMÁT zippeld (a manifest a zip gyökerében vagy egyetlen felső mappában). Telepítés: oldalsáv → Bővítmények → Bővítmény hozzáadása. Ha a manifest hibás, a varázsló a validátor pontos üzenetét mutatja — azt kell javítani.',
          'Fejlesztés közben: az első telepítés után a kicsomagolt fájlokat közvetlenül szerkesztheted az app adatmappájában (%APPDATA%/treemonk/plugins/<id>), és a panel fejlécében lévő újratöltés gombbal frissíthetsz. Az azonos id-jű zip újratelepítése helyben frissít — a bekapcsolt állapot és a token megmarad.'
        ]
      },
      {
        title: '7 · Teljes API-referencia',
        apiRef: true,
        paras: [
          'Alap-URL: TM.api (http://127.0.0.1:<port>). Hitelesítés: Authorization: Bearer <TM.token> — a TM.fetch ezt magától intézi. Hibák: 401 érvénytelen token, 403 nem engedélyezett jogosultság, 404 ismeretlen id/útvonal; a hibatest { "error": "…" }. A dátumok ISO-szerű sztringek (lehet csak évszám vagy szöveges, pl. „abt 1850”) — évkinyerés: /\\d{4}/. Az id-k átlátszatlan sztringek: soha ne találd ki, mindig keresd ki őket. Minden írás bekerül az előzménynaplóba és visszavonható az appban.'
        ]
      },
      {
        title: '8 · Kiadási ellenőrzőlista',
        list: [
          'description + minden menücím hu/en/de nyelven (a telepítő ellenőrzi); fr, ha támogatod',
          'Minden látható szöveg TM.t({...})-n megy át',
          'Világosban ÉS sötétben is jó (válts témát — a panel újratölt)',
          'Színek a --tm-* változókból / SDK-osztályokból',
          'Lucide-stílusú SVG-ikon (vagy tudatosan választott emoji)',
          'Csak a ténylegesen használt jogosultságok',
          'Felhasználói szöveg textContent-tel kerül a DOM-ba (XSS!)',
          'Verziószám emelve a manifest.json-ban minden kiadásnál'
        ]
      }
    ]
  },
  en: {
    title: 'Build a plugin',
    intro:
      'A TreeMonk plugin is a sandboxed web panel: a folder with a manifest.json and an HTML file, zipped. No build tooling, npm or framework required. The bundled longevity-top example is a complete, commented template.',
    sections: [
      {
        title: '1 · The sandbox — what a plugin can and cannot do',
        paras: [
          'Your panel runs in a sandboxed iframe: no Node, no Electron APIs. Its Content-Security-Policy allows network access to http://127.0.0.1 only — data physically cannot be sent to the internet.',
          "Every API call is authenticated by the plugin's OWN token, valid only for the permissions the manifest declares. The user consents to them when enabling and can revoke at any time by disabling."
        ]
      },
      {
        title: '2 · File layout and manifest.json',
        paras: [
          'my-plugin/ → manifest.json + index.html (+ icon.svg). The installer validates every field — the description and every menu title MUST be given in the three required languages (hu/en/de); French is supported when supplied.',
          'The id is lowercase letters/digits/dashes (2–64 chars); "sdk" is reserved. permissions values: read, write, documents. icon is a Lucide-style SVG in your zip (24×24 viewBox, fill="none", stroke="#000", stroke-width 2) — the app renders it as a currentColor mask, so it tints exactly like the built-in icons. An emoji also works.'
        ],
        code: MANIFEST_CODE
      },
      {
        title: '3 · Boot parameters (URL hash)',
        paras: ['Your entry HTML receives everything in the URL hash:'],
        table: {
          head: ['Param', 'Meaning'],
          rows: [
            ['api', 'http://127.0.0.1:<port> — the local API base'],
            ['token', "The plugin's own scoped Bearer token"],
            ['lang', "hu | en | de | fr — the app's UI language"],
            ['theme', "light | dark — the app's theme"]
          ]
        }
      },
      {
        title: '4 · The official SDK (strongly expected)',
        paras: [
          'Both files are served by the app itself from the reserved sdk host, offline too. treemonk.js parses the hash params, stamps <html data-theme> and exposes the TM helper: TM.t({hu,en,de,fr}) for language, TM.fetch(path) for the API (auth + JSON handled), TM.api / TM.token / TM.lang / TM.theme.',
          "treemonk.css provides TreeMonk's look: .tm-card, .tm-row, .tm-badge, .tm-btn, .tm-btn-primary, .tm-input, .tm-table, .tm-sub, .tm-muted, .tm-state. For custom CSS use the variables: --tm-fg, --tm-muted, --tm-card, --tm-card-solid, --tm-border, --tm-accent, --tm-accent-soft, --tm-danger, --tm-radius. NEVER hard-code text or background colors — that is what makes dark mode automatic.",
          'The app reloads your panel whenever the user switches language or theme — no runtime handling needed.'
        ],
        code: HTML_CODE
      },
      {
        title: '5 · Permissions and the API',
        table: {
          head: ['Permission', 'Grants'],
          rows: [
            ['read', 'Every GET: people (list/search/detail), families, life events, pedigree, atlas points, places, stats, GEDCOM export'],
            ['write', 'POST/PATCH/DELETE: create/update/delete people, families, life events — through the same layer as the UI (audit log + undo included)'],
            ['documents', 'Raw document files (/api/v1/documents/{id}/file) — photos, scanned records']
          ]
        },
        paras: [
          'The API is self-documenting: with the server running, http://127.0.0.1:<port>/docs gives a multilingual reference and /api/v1/openapi.json a machine-readable schema. Only request permissions you actually use — the user sees the badges before enabling.'
        ]
      },
      {
        title: '6 · Packaging, installing, developing',
        paras: [
          "Zip the folder's CONTENTS (manifest at the zip root or inside a single top-level folder). Install via sidebar → Plugins → Add plugin. If the manifest is invalid, the wizard shows the validator's exact message — that is what to fix.",
          "While developing: after the first install you can edit the extracted files directly in the app's data folder (%APPDATA%/treemonk/plugins/<id>) and use the reload button in the panel header. Re-installing a zip with the same id updates in place — enabled state and token survive."
        ]
      },
      {
        title: '7 · Full API reference',
        apiRef: true,
        paras: [
          'Base URL: TM.api (http://127.0.0.1:<port>). Auth: Authorization: Bearer <TM.token> — TM.fetch handles it. Errors: 401 invalid token, 403 permission not granted, 404 unknown id/route; error body is { "error": "…" }. Dates are ISO-ish strings (may be a bare year or textual, e.g. "abt 1850") — extract years with /\\d{4}/. Ids are opaque strings: never invent them, always look them up. Every write is audit-logged and undoable in the app.'
        ]
      },
      {
        title: '8 · Release checklist',
        list: [
          'description + every menu title in hu/en/de (the installer checks); add fr when supported',
          'All visible text goes through TM.t({...})',
          'Looks right in light AND dark (toggle the theme — your panel reloads)',
          'Colors come from --tm-* variables / SDK classes',
          'Lucide-style SVG icon (or a deliberate emoji)',
          'Only the permissions you actually call',
          'User-sourced strings rendered with textContent (XSS!)',
          'Version bumped in manifest.json on every release'
        ]
      }
    ]
  },
  fr: {
    title: 'Créer un plugin',
    intro:
      'Un plugin TreeMonk est un panneau web isolé : un dossier contenant un manifest.json et un fichier HTML, compressé au format zip. Aucun outil de build, npm ou framework n’est nécessaire. L’exemple longevity-top fourni avec l’application est un modèle complet et commenté.',
    sections: [
      {
        title: '1 · La sandbox — ce qu’un plugin peut faire ou non',
        paras: [
          'Votre panneau s’exécute dans une iframe sandboxée : il n’a accès ni à Node ni aux API Electron. Sa Content-Security-Policy autorise uniquement les requêtes réseau vers http://127.0.0.1 — les données ne peuvent donc pas être envoyées sur Internet.',
          'Chaque appel d’API est authentifié par le PROPRE token du plugin, limité aux permissions déclarées dans le manifeste. L’utilisateur les accepte lors de l’activation et peut les révoquer à tout moment en désactivant le plugin.'
        ]
      },
      {
        title: '2 · Structure des fichiers et manifest.json',
        paras: [
          'my-plugin/ → manifest.json + index.html (+ icon.svg). L’installateur valide chaque champ : la description et chaque titre de menu DOIVENT être fournis dans les trois langues requises (hu/en/de) ; le français est pris en charge lorsqu’il est fourni.',
          'L’id contient des lettres minuscules, des chiffres et des tirets (2 à 64 caractères) ; « sdk » est réservé. Les valeurs possibles de permissions sont read, write et documents. icon est un SVG de style Lucide dans votre zip (viewBox 24×24, fill="none", stroke="#000", stroke-width 2) — l’application l’affiche comme un masque currentColor, afin qu’il se colore comme les icônes intégrées. Un emoji fonctionne également.'
        ],
        code: MANIFEST_CODE
      },
      {
        title: '3 · Paramètres de démarrage (fragment d’URL)',
        paras: ['Votre fichier HTML d’entrée reçoit toutes les informations dans le fragment de l’URL :'],
        table: {
          head: ['Paramètre', 'Signification'],
          rows: [
            ['api', 'http://127.0.0.1:<port> — l’adresse de l’API locale'],
            ['token', 'Le token Bearer propre au plugin, limité par ses permissions'],
            ['lang', 'hu | en | de | fr — la langue de l’application'],
            ['theme', 'light | dark — le thème de l’application']
          ]
        }
      },
      {
        title: '4 · Le SDK officiel (fortement recommandé)',
        paras: [
          'Les deux fichiers sont servis directement par l’application depuis l’hôte réservé sdk, y compris hors ligne. treemonk.js lit les paramètres du fragment, ajoute <html data-theme> et expose l’utilitaire TM : TM.t({hu,en,de,fr}) pour la langue, TM.fetch(path) pour l’API (authentification et JSON gérés), ainsi que TM.api / TM.token / TM.lang / TM.theme.',
          'treemonk.css fournit le style TreeMonk : .tm-card, .tm-row, .tm-badge, .tm-btn, .tm-btn-primary, .tm-input, .tm-table, .tm-sub, .tm-muted, .tm-state. Pour votre CSS, utilisez les variables --tm-fg, --tm-muted, --tm-card, --tm-card-solid, --tm-border, --tm-accent, --tm-accent-soft, --tm-danger et --tm-radius. Ne codez JAMAIS en dur les couleurs du texte ou de l’arrière-plan : c’est ce qui rend le mode sombre automatique.',
          'L’application recharge votre panneau lorsque l’utilisateur change de langue ou de thème : aucune gestion dynamique n’est nécessaire.'
        ],
        code: HTML_CODE
      },
      {
        title: '5 · Permissions et API',
        table: {
          head: ['Permission', 'Accès accordé'],
          rows: [
            ['read', 'Tous les GET : personnes (liste/recherche/détails), familles, événements de vie, arbre généalogique, points cartographiques, lieux, statistiques et export GEDCOM'],
            ['write', 'POST/PATCH/DELETE : créer, modifier et supprimer des personnes, familles et événements de vie — via la même couche que l’interface (journal et annulation inclus)'],
            ['documents', 'Fichiers de documents bruts (/api/v1/documents/{id}/file) — photos et documents numérisés']
          ]
        },
        paras: [
          'L’API est auto-documentée : avec le serveur en fonctionnement, http://127.0.0.1:<port>/docs fournit une référence multilingue et /api/v1/openapi.json un schéma lisible par les machines. Ne demandez que les permissions réellement utilisées : l’utilisateur voit les badges avant l’activation.'
        ]
      },
      {
        title: '6 · Empaquetage, installation et développement',
        paras: [
          'Compressez le CONTENU du dossier (le manifeste doit être à la racine du zip ou dans un unique dossier parent). Installez-le depuis la barre latérale → Plugins → Ajouter un plugin. Si le manifeste est invalide, l’assistant affiche le message exact du validateur : c’est ce qu’il faut corriger.',
          'Pendant le développement, après la première installation, vous pouvez modifier directement les fichiers extraits dans le dossier de données de l’application (%APPDATA%/treemonk/plugins/<id>) et utiliser le bouton de rechargement dans l’en-tête du panneau. Réinstaller un zip avec le même id met à jour le plugin sur place : son état d’activation et son token sont conservés.'
        ]
      },
      {
        title: '7 · Référence complète de l’API',
        apiRef: true,
        paras: [
          'URL de base : TM.api (http://127.0.0.1:<port>). Authentification : Authorization: Bearer <TM.token> — TM.fetch s’en charge. Erreurs : 401 token invalide, 403 permission non accordée, 404 identifiant ou route inconnue ; le corps d’erreur est { "error": "…" }. Les dates sont des chaînes de type ISO (année seule ou texte possible, par ex. « abt 1850 ») ; extrayez les années avec /\\d{4}/. Les identifiants sont des chaînes opaques : ne les inventez jamais, recherchez-les toujours. Chaque écriture est journalisée et peut être annulée dans l’application.'
        ]
      },
      {
        title: '8 · Checklist de mise en production',
        list: [
          'La description et chaque titre de menu sont renseignés en hu/en/de (l’installateur les vérifie) ; ajoutez fr lorsque cette traduction est disponible',
          'Tout texte visible passe par TM.t({...})',
          'Le rendu est correct en mode clair ET sombre (changez de thème : le panneau est rechargé)',
          'Les couleurs viennent des variables --tm-* / classes du SDK',
          'Icône SVG de style Lucide (ou emoji choisi volontairement)',
          'Uniquement les permissions réellement utilisées',
          'Les textes fournis par l’utilisateur sont rendus avec textContent (XSS !)',
          'Le numéro de version du manifest.json est augmenté à chaque publication'
        ]
      }
    ]
  },
  de: {
    title: 'Erweiterung entwickeln',
    intro:
      'Eine TreeMonk-Erweiterung ist ein isoliertes Web-Panel: ein Ordner mit manifest.json und einer HTML-Datei, gezippt. Kein Build-System, kein npm, kein Framework nötig. Das mitgelieferte Beispiel longevity-top ist eine vollständige, kommentierte Vorlage.',
    sections: [
      {
        title: '1 · Die Sandbox — was eine Erweiterung kann und was nicht',
        paras: [
          'Das Panel läuft in einem isolierten iframe: kein Node, keine Electron-APIs. Seine Content-Security-Policy erlaubt Netzwerkzugriff ausschließlich auf http://127.0.0.1 — Daten können physisch nicht ins Internet gesendet werden.',
          'Jeder API-Aufruf wird mit dem EIGENEN Token der Erweiterung authentifiziert, gültig nur für die im Manifest deklarierten Berechtigungen. Der Nutzer stimmt beim Aktivieren zu und kann jederzeit per Deaktivieren widerrufen.'
        ]
      },
      {
        title: '2 · Dateistruktur und manifest.json',
        paras: [
          'my-plugin/ → manifest.json + index.html (+ icon.svg). Der Installer validiert jedes Feld — die Beschreibung und jeder Menütitel MÜSSEN in allen drei Sprachen (hu/en/de) vorliegen, sonst wird das Zip abgelehnt.',
          'Die id besteht aus Kleinbuchstaben/Ziffern/Bindestrichen (2–64 Zeichen); „sdk“ ist reserviert. permissions-Werte: read, write, documents. icon ist ein SVG im Lucide-Stil im Zip (24×24 viewBox, fill="none", stroke="#000", stroke-width 2) — die App rendert es als currentColor-Maske, es färbt sich also exakt wie die eingebauten Icons. Ein Emoji geht auch.'
        ],
        code: MANIFEST_CODE
      },
      {
        title: '3 · Startparameter (URL-Hash)',
        paras: ['Die Einstiegs-HTML erhält alles im URL-Hash:'],
        table: {
          head: ['Parameter', 'Bedeutung'],
          rows: [
            ['api', 'http://127.0.0.1:<port> — Basis der lokalen API'],
            ['token', 'Das eigene, eingeschränkte Bearer-Token der Erweiterung'],
            ['lang', 'hu | en | de | fr — die Sprache der App'],
            ['theme', 'light | dark — das Design der App']
          ]
        }
      },
      {
        title: '4 · Das offizielle SDK (dringend erwartet)',
        paras: [
          'Beide Dateien liefert die App selbst vom reservierten sdk-Host, auch offline. treemonk.js liest die Hash-Parameter, setzt <html data-theme> und stellt den TM-Helfer bereit: TM.t({hu,en,de,fr}) für die Sprache, TM.fetch(pfad) für die API (Auth + JSON erledigt), TM.api / TM.token / TM.lang / TM.theme.',
          'treemonk.css liefert das TreeMonk-Erscheinungsbild: .tm-card, .tm-row, .tm-badge, .tm-btn, .tm-btn-primary, .tm-input, .tm-table, .tm-sub, .tm-muted, .tm-state. Für eigenes CSS die Variablen verwenden: --tm-fg, --tm-muted, --tm-card, --tm-card-solid, --tm-border, --tm-accent, --tm-accent-soft, --tm-danger, --tm-radius. NIEMALS Text- oder Hintergrundfarben hart codieren — genau das macht den Dunkelmodus automatisch.',
          'Bei Sprach- oder Themenwechsel lädt die App dein Panel neu — Laufzeit-Handling ist nicht nötig.'
        ],
        code: HTML_CODE
      },
      {
        title: '5 · Berechtigungen und die API',
        table: {
          head: ['Berechtigung', 'Gewährt'],
          rows: [
            ['read', 'Jedes GET: Personen (Liste/Suche/Detail), Familien, Lebensereignisse, Ahnentafel, Kartenpunkte, Orte, Statistik, GEDCOM-Export'],
            ['write', 'POST/PATCH/DELETE: Personen/Familien/Lebensereignisse anlegen, ändern, löschen — über dieselbe Schicht wie die UI (Änderungsverlauf + Rückgängig inklusive)'],
            ['documents', 'Rohe Dokumentdateien (/api/v1/documents/{id}/file) — Fotos, gescannte Urkunden']
          ]
        },
        paras: [
          'Die API ist selbstdokumentierend: Bei laufendem Server liefert http://127.0.0.1:<port>/docs eine mehrsprachige Referenz, /api/v1/openapi.json ein maschinenlesbares Schema. Fordere nur Berechtigungen an, die du wirklich nutzt — der Nutzer sieht die Abzeichen vor dem Aktivieren.'
        ]
      },
      {
        title: '6 · Paketieren, Installieren, Entwickeln',
        paras: [
          'Zippe den INHALT des Ordners (Manifest im Zip-Stamm oder in einem einzigen Oberordner). Installation: Seitenleiste → Erweiterungen → Erweiterung hinzufügen. Ist das Manifest ungültig, zeigt der Assistent die exakte Validator-Meldung — genau das ist zu beheben.',
          'Beim Entwickeln: Nach der ersten Installation kannst du die entpackten Dateien direkt im Datenordner der App bearbeiten (%APPDATA%/treemonk/plugins/<id>) und den Neu-laden-Knopf in der Panel-Kopfzeile nutzen. Ein Zip mit derselben id erneut zu installieren aktualisiert in place — Aktiv-Status und Token bleiben erhalten.'
        ]
      },
      {
        title: '7 · Vollständige API-Referenz',
        apiRef: true,
        paras: [
          'Basis-URL: TM.api (http://127.0.0.1:<port>). Auth: Authorization: Bearer <TM.token> — TM.fetch erledigt das. Fehler: 401 ungültiges Token, 403 Berechtigung nicht gewährt, 404 unbekannte Id/Route; Fehlerkörper { "error": "…" }. Daten sind ISO-artige Strings (auch bloße Jahreszahl oder Text, z. B. „abt 1850“) — Jahr per /\\d{4}/ extrahieren. Ids sind opake Strings: nie erfinden, immer nachschlagen. Jeder Schreibzugriff landet im Änderungsverlauf und ist in der App rückgängig machbar.'
        ]
      },
      {
        title: '8 · Release-Checkliste',
        list: [
          'description + jeder Menütitel in hu/en/de (der Installer prüft); fr, wenn unterstützt',
          'Jeder sichtbare Text läuft über TM.t({...})',
          'Sieht in Hell UND Dunkel richtig aus (Design umschalten — das Panel lädt neu)',
          'Farben kommen aus --tm-*-Variablen / SDK-Klassen',
          'SVG-Icon im Lucide-Stil (oder ein bewusst gewähltes Emoji)',
          'Nur tatsächlich genutzte Berechtigungen',
          'Nutzerdaten mit textContent ins DOM (XSS!)',
          'Version in manifest.json bei jedem Release erhöht'
        ]
      }
    ]
  }
}

export function PluginDevGuideView(): JSX.Element {
  const { t, i18n } = useTranslation()
  const requestedLanguage = i18n.language.slice(0, 2).toLowerCase()
  const lang: AppLanguage = isAppLanguage(requestedLanguage) ? requestedLanguage : 'en'
  const guide = useMemo(() => GUIDES[lang] ?? GUIDES.en, [lang])

  const copySpec = (): void => {
    void navigator.clipboard.writeText(PLUGIN_LLM_SPEC)
    toast.success(t('plugins.copiedForLlm'))
  }

  return (
    <Page data-testid="plugin-guide-view">
      <PageHeader
        view="pluginGuide"
        title={guide.title}
        actions={
          <Button size="sm" onClick={copySpec} className="h-9 gap-2" data-testid="plugin-guide-copy">
            <Copy className="h-4 w-4" />
            {t('plugins.copyForLlm')}
          </Button>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-6 py-6">
          <p className="mb-2 text-sm text-muted-foreground">{guide.intro}</p>
          <p className="mb-6 rounded-xl border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
            {t('plugins.copyForLlmDesc')}
          </p>

          <div className="space-y-6">
            {guide.sections.map((s) => (
              <section key={s.title} className="rounded-2xl border border-border bg-card p-5">
                <h2 className="mb-2 text-sm font-bold">{s.title}</h2>
                {s.paras?.map((p) => (
                  <p key={p.slice(0, 24)} className="mb-2 text-sm leading-relaxed text-muted-foreground">
                    {p}
                  </p>
                ))}
                {s.table && (
                  <table className="mt-2 w-full text-sm">
                    <thead>
                      <tr>
                        {s.table.head.map((h) => (
                          <th
                            key={h}
                            className="border-b border-border px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {s.table.rows.map((r) => (
                        <tr key={r[0]}>
                          <td className="border-b border-border/60 px-2 py-1.5 font-mono text-xs text-primary">{r[0]}</td>
                          <td className="border-b border-border/60 px-2 py-1.5 text-muted-foreground">{r[1]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {s.code && (
                  <pre className="mt-3 overflow-x-auto rounded-xl border border-border bg-secondary/50 p-3 font-mono text-xs leading-relaxed">
                    {s.code}
                  </pre>
                )}
                {s.apiRef && (
                  <>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full text-sm">
                        <tbody>
                          {API_ROWS.map((r) => (
                            <tr key={`${r.m} ${r.p}`}>
                              <td className="whitespace-nowrap border-b border-border/60 px-2 py-1.5 align-top font-mono text-[11px] font-bold">
                                <span
                                  className={
                                    r.m === 'GET'
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : r.m === 'DELETE'
                                        ? 'text-rose-600 dark:text-rose-400'
                                        : 'text-amber-600 dark:text-amber-400'
                                  }
                                >
                                  {r.m}
                                </span>
                              </td>
                              <td className="border-b border-border/60 px-2 py-1.5 align-top font-mono text-xs text-primary">
                                {r.p}
                              </td>
                              <td className="whitespace-nowrap border-b border-border/60 px-2 py-1.5 align-top">
                                <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                  {r.scope}
                                </span>
                              </td>
                              <td className="border-b border-border/60 px-2 py-1.5 align-top text-xs text-muted-foreground">
                                {r.d[lang] ?? r.d.en}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <pre className="mt-3 overflow-x-auto rounded-xl border border-border bg-secondary/50 p-3 font-mono text-xs leading-relaxed">
                      {SHAPES_CODE}
                    </pre>
                    <h3 className="mb-1 mt-4 text-sm font-bold">
                      {{ hu: 'Példa kérések és válaszok', en: 'Example requests & responses', de: 'Beispiel-Anfragen und -Antworten', fr: 'Exemples de requêtes et de réponses', it: 'Esempi di richieste e risposte', es: 'Ejemplos de solicitudes y respuestas', ru: 'Примеры запросов и ответов', pl: 'Przykładowe żądania i odpowiedzi', pt: 'Exemplos de solicitações e respostas' }[lang]}
                    </h3>
                    <p className="mb-2 text-xs text-muted-foreground">
                      {{
                        hu: 'Valósághű mintaadatokkal — a mezőnevek és a válaszborítékok innen másolhatók.',
                        en: 'With realistic sample data — copy field names and response envelopes from here.',
                        de: 'Mit realistischen Beispieldaten — Feldnamen und Antwort-Umschläge hier abschreiben.',
                        fr: 'Avec des données réalistes — copiez ici les noms de champs et les enveloppes de réponse.',
                        it: 'Con dati di esempio realistici — copia da qui i nomi dei campi e le buste di risposta.',
                        es: 'Con datos de ejemplo realistas — copia de aquí los nombres de campos y los sobres de respuesta.',
                        ru: 'С реалистичными примерами данных — копируйте отсюда имена полей и конверты ответов.',
                        pl: 'Z realistycznymi danymi przykładowymi — kopiuj stąd nazwy pól i koperty odpowiedzi.',
                        pt: 'Com dados de exemplo realistas — copie daqui os nomes dos campos e os envelopes de resposta.'
                      }[lang]}
                    </p>
                    <pre className="overflow-x-auto rounded-xl border border-border bg-secondary/50 p-3 font-mono text-xs leading-relaxed">
                      {API_EXAMPLES}
                    </pre>
                  </>
                )}
                {s.list && (
                  <ul className="mt-2 space-y-1.5">
                    {s.list.map((item) => (
                      <li key={item} className="flex items-start gap-2 text-sm text-muted-foreground">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/60" />
                        {item}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </div>
      </div>
    </Page>
  )
}
