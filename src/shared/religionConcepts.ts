/**
 * Religion / denomination dictionary for the data-cleanup wizard.
 *
 * Church records abbreviate the denomination in a dozen ways ("r.k.", "róm.
 * kat.", "gör. kel.", "ág. h. ev.", "h. h.") and imports bring it in other
 * languages ("Roman Catholic", "röm.-kath.", "rzymskokatolickie"). To a
 * statistic every spelling is a different religion. This table recognises the
 * common spellings of each denomination, so the wizard can offer to unify them.
 *
 * Matching is deliberately literal: the value is folded (case, accents,
 * punctuation, spacing and filler words such as "vallású" or "Kirche" ignored)
 * and must then equal one of the aliases, or be one typo away from a long one.
 * Nothing is merged on a guess: the wizard only suggests, the user decides.
 *
 * Labels are the forms the religion field's quick-pick list offers in each UI
 * language (lib/religions.ts), so a unified value matches what the picker types.
 */

export type ReligionConceptId =
  | 'romanCatholic'
  | 'greekCatholic'
  | 'protestant'
  | 'lutheran'
  | 'reformed'
  | 'jewish'
  | 'orthodox'
  | 'unitarian'
  | 'baptist'
  | 'methodist'
  | 'adventist'
  | 'pentecostal'
  | 'anglican'
  | 'presbyterian'
  | 'muslim'
  | 'none'

type Lang = 'hu' | 'en' | 'de' | 'fr' | 'it' | 'es' | 'ru' | 'pl' | 'pt'

interface Concept {
  id: ReligionConceptId
  labels: Record<Lang, string>
  aliases: string[]
}

const CONCEPTS: Concept[] = [
  {
    id: 'romanCatholic',
    labels: {
      hu: 'Római katolikus',
      en: 'Roman Catholic',
      de: 'Römisch-katholisch',
      fr: 'Catholique romaine',
      it: 'Cattolica romana',
      es: 'Católica romana',
      ru: 'Римско-католическая',
      pl: 'Rzymskokatolickie',
      pt: 'Católica romana'
    },
    aliases: [
      'római katolikus', 'római katholikus', 'római kat.', 'róm. kat.', 'róm. katolikus', 'rom. kat.',
      'r. kat.', 'r. katolikus', 'r. k.', 'rk', 'katolikus', 'katholikus', 'kat.', 'kath.',
      'catholic', 'roman catholic', 'r. c.', 'rc',
      'römisch-katholisch', 'römisch-katholische', 'röm.-kath.', 'rom.-kath.', 'katholisch', 'katholische',
      'cattolica romana', 'cattolico romano', 'cattolica', 'cattolico',
      'católica romana', 'católico romano', 'católica', 'católico',
      'catholique', 'catholique romaine', 'catholique romain',
      'rzymskokatolickie', 'rzymskokatolicki', 'rzymskokatolicka', 'rzym.-kat.', 'katolickie', 'katolicki',
      'римско-католическая', 'римско-католический', 'католическая', 'католический', 'католик',
      'romano-catolic', 'romano-catolică', 'rímskokatolícke', 'rímskokatolícka', 'římskokatolické',
      'římskokatolická', 'rimokatolik', 'rimokatolička', 'rimokatoličko', 'rimskokatoliška'
    ]
  },
  {
    id: 'greekCatholic',
    labels: {
      hu: 'Görögkatolikus',
      en: 'Greek Catholic',
      de: 'Griechisch-katholisch',
      fr: 'Catholique grecque',
      it: 'Greco-cattolica',
      es: 'Greco-católica',
      ru: 'Греко-католическая',
      pl: 'Greckokatolickie',
      pt: 'Greco-católica'
    },
    aliases: [
      'görögkatolikus', 'görög katolikus', 'gör. kat.', 'gör. katolikus', 'görög kat.', 'g. kat.', 'g. k.', 'gk',
      'greek catholic', 'byzantine catholic', 'ruthenian catholic', 'ukrainian catholic',
      'griechisch-katholisch', 'griechisch-katholische', 'gr.-kath.', 'griech.-kath.',
      'greckokatolickie', 'greckokatolicki', 'greckokatolicka', 'gr.-kat.',
      'greco-cattolica', 'greco-cattolico', 'greco-católica', 'greco-católico',
      'catholique grecque', 'gréco-catholique',
      'греко-католическая', 'греко-католический', 'униатская',
      'greco-catolic', 'greco-catolică', 'gréckokatolícke', 'gréckokatolícka', 'řeckokatolické',
      'grkokatolik', 'grkokatolička'
    ]
  },
  {
    id: 'protestant',
    labels: {
      hu: 'Protestáns',
      en: 'Protestant',
      de: 'Evangelisch',
      fr: 'Protestante',
      it: 'Protestante',
      es: 'Protestante',
      ru: 'Протестантская',
      pl: 'Protestanckie',
      pt: 'Protestante'
    },
    aliases: [
      'protestáns', 'protestant', 'protestantisch', 'evangelisch', 'evangelische',
      'protestanckie', 'protestancki', 'protestante', 'протестантская', 'протестантский', 'протестант'
    ]
  },
  {
    id: 'lutheran',
    labels: {
      hu: 'Evangélikus',
      en: 'Lutheran',
      de: 'Evangelisch-lutherisch',
      fr: 'Luthérienne',
      it: 'Luterana',
      es: 'Luterana',
      ru: 'Лютеранская',
      pl: 'Luterańskie',
      pt: 'Luterana'
    },
    aliases: [
      // "ev." / "evang." are the Hungarian abbreviations of evangélikus.
      'evangélikus', 'ev.', 'evang.', 'ág. h. ev.', 'ágh. ev.', 'ág. hitv. ev.', 'ág. ev.', 'a. h. ev.',
      'ágostai hitvallású evangélikus', 'ágostai evangélikus', 'lutheránus', 'luteránus',
      'lutheran', 'evangelical lutheran', 'evangelisch-lutherisch', 'evangelisch-lutherische',
      'ev.-luth.', 'lutherisch', 'lutherische', 'luth.',
      'luterańskie', 'luterański', 'ewangelicko-augsburskie', 'ewangelickie',
      'luterana', 'luterano', 'luthérienne', 'luthérien',
      'лютеранская', 'лютеранский', 'лютеранин',
      'evanjelické', 'evanjelická', 'evanjelické a. v.', 'evangelická', 'evanghelic', 'evanghelică', 'evangelička'
    ]
  },
  {
    id: 'reformed',
    labels: {
      hu: 'Református',
      en: 'Reformed / Calvinist',
      de: 'Reformiert',
      fr: 'Réformée / calviniste',
      it: 'Riformata / calvinista',
      es: 'Reformada / calvinista',
      ru: 'Реформатская / кальвинистская',
      pl: 'Reformowane / kalwińskie',
      pt: 'Reformada / calvinista'
    },
    aliases: [
      'református', 'ref.', 'rf.', 'ev. ref.', 'evangélikus református', 'helvét hitvallású',
      'helvét hitvallású református', 'h. h.', 'helv.', 'h. hitv.', 'kálvinista',
      'reformed', 'calvinist', 'reformed / calvinist', 'reformiert', 'reformierte', 'ev.-ref.',
      'evangelisch-reformiert', 'evangelisch-reformierte',
      'reformowane', 'reformowane / kalwińskie', 'kalwińskie', 'ewangelicko-reformowane',
      'riformata', 'riformato', 'riformata / calvinista', 'calvinista',
      'reformada', 'reformado', 'reformada / calvinista', 'réformée', 'réformé', 'réformée / calviniste', 'calviniste',
      'реформатская', 'реформатская / кальвинистская', 'кальвинистская', 'реформат',
      'reformat', 'reformată', 'reformovaná', 'reformované', 'reformirana'
    ]
  },
  {
    id: 'jewish',
    labels: {
      hu: 'Izraelita',
      en: 'Jewish',
      de: 'Jüdisch',
      fr: 'Juive',
      it: 'Ebraica',
      es: 'Judía',
      ru: 'Иудейская',
      pl: 'Żydowskie',
      pt: 'Judaica'
    },
    aliases: [
      'izraelita', 'izr.', 'izraelit', 'zsidó', 'mózes vallású', 'mózeshitű', 'mózes hitű', 'mózeshívő', 'héber',
      'jewish', 'jew', 'judaism', 'hebrew', 'israelite',
      'jüdisch', 'jüdische', 'juedisch', 'israelitisch', 'israelitische', 'isr.', 'mosaisch', 'mos.',
      'żydowskie', 'żydowski', 'mojżeszowe', 'mojżeszowy',
      'ebraica', 'ebreo', 'israelita', 'judía', 'judío', 'judaica', 'judeu', 'judaico',
      'juive', 'juif', 'israélite',
      'иудейская', 'иудей', 'еврейская', 'еврей',
      'mozaic', 'mozaică', 'židovské', 'židovská', 'izraelitské', 'izraelitská'
    ]
  },
  {
    id: 'orthodox',
    labels: {
      hu: 'Ortodox',
      en: 'Orthodox',
      de: 'Orthodox',
      fr: 'Orthodoxe',
      it: 'Ortodossa',
      es: 'Ortodoxa',
      ru: 'Православная',
      pl: 'Prawosławne',
      pt: 'Ortodoxa'
    },
    aliases: [
      'ortodox', 'görögkeleti', 'görög keleti', 'gör. kel.', 'g. kel.', 'gkel', 'görögkeleti ortodox',
      'román ortodox', 'szerb ortodox', 'pravoszláv',
      'orthodox', 'eastern orthodox', 'greek orthodox', 'russian orthodox', 'romanian orthodox', 'serbian orthodox',
      'griechisch-orthodox', 'griechisch-orthodoxe', 'gr.-orth.', 'orth.', 'orthodoxe',
      'prawosławne', 'prawosławny', 'prawosławna', 'ortodossa', 'ortodosso', 'ortodoxa', 'ortodoxo',
      'православная', 'православный', 'православие',
      'ortodoxă', 'pravoslávne', 'pravoslavné', 'pravoslavna', 'pravoslavni', 'srpska pravoslavna'
    ]
  },
  {
    id: 'unitarian',
    labels: {
      hu: 'Unitárius',
      en: 'Unitarian',
      de: 'Unitarisch',
      fr: 'Unitarienne',
      it: 'Unitariana',
      es: 'Unitaria',
      ru: 'Унитарианская',
      pl: 'Unitariańskie',
      pt: 'Unitária'
    },
    aliases: [
      'unitárius', 'unit.', 'unitarian', 'unitarisch', 'unitariańskie', 'unitariana', 'unitariano',
      'unitaria', 'unitario', 'unitarienne', 'unitarien', 'unitária', 'унитарианская', 'unitariană', 'unitárske'
    ]
  },
  {
    id: 'baptist',
    labels: {
      hu: 'Baptista',
      en: 'Baptist',
      de: 'Baptisten',
      fr: 'Baptiste',
      it: 'Battista',
      es: 'Bautista',
      ru: 'Баптистская',
      pl: 'Baptystyczne',
      pt: 'Batista'
    },
    aliases: [
      'baptista', 'bapt.', 'baptist', 'baptists', 'baptisten', 'baptistisch', 'baptystyczne', 'baptysta',
      'battista', 'bautista', 'baptiste', 'batista', 'баптистская', 'баптист', 'baptistă'
    ]
  },
  {
    id: 'methodist',
    labels: {
      hu: 'Metodista',
      en: 'Methodist',
      de: 'Methodisten',
      fr: 'Méthodiste',
      it: 'Metodista',
      es: 'Metodista',
      ru: 'Методистская',
      pl: 'Metodystyczne',
      pt: 'Metodista'
    },
    aliases: [
      'metodista', 'methodist', 'methodisten', 'methodistisch', 'metodystyczne', 'metodysta',
      'méthodiste', 'методистская', 'методист'
    ]
  },
  {
    id: 'adventist',
    labels: {
      hu: 'Adventista',
      en: 'Adventist',
      de: 'Adventisten',
      fr: 'Adventiste',
      it: 'Avventista',
      es: 'Adventista',
      ru: 'Адвентистская',
      pl: 'Adwentystyczne',
      pt: 'Adventista'
    },
    aliases: [
      'adventista', 'hetednapos adventista', 'adventist', 'seventh-day adventist', 'adventisten',
      'siebenten-tags-adventisten', 'adwentystyczne', 'adwentysta', 'avventista', 'adventiste',
      'адвентистская', 'адвентист'
    ]
  },
  {
    id: 'pentecostal',
    labels: {
      hu: 'Pünkösdi',
      en: 'Pentecostal',
      de: 'Pfingstler',
      fr: 'Pentecôtiste',
      it: 'Pentecostale',
      es: 'Pentecostal',
      ru: 'Пятидесятническая',
      pl: 'Zielonoświątkowe',
      pt: 'Pentecostal'
    },
    aliases: [
      'pünkösdi', 'pünkösdista', 'pentecostal', 'pfingstler', 'pfingstlich', 'zielonoświątkowe',
      'zielonoświątkowy', 'pentecostale', 'pentecôtiste', 'пятидесятническая', 'пятидесятник', 'penticostal'
    ]
  },
  {
    id: 'anglican',
    labels: {
      hu: 'Anglikán',
      en: 'Anglican',
      de: 'Anglikanisch',
      fr: 'Anglicane',
      it: 'Anglicana',
      es: 'Anglicana',
      ru: 'Англиканская',
      pl: 'Anglikańskie',
      pt: 'Anglicana'
    },
    aliases: [
      'anglikán', 'anglican', 'church of england', 'episcopal', 'episcopalian', 'anglikanisch',
      'anglikańskie', 'anglicana', 'anglicano', 'anglicane', 'англиканская', 'англиканский'
    ]
  },
  {
    id: 'presbyterian',
    labels: {
      hu: 'Presbiteriánus',
      en: 'Presbyterian',
      de: 'Presbyterianisch',
      fr: 'Presbytérienne',
      it: 'Presbiteriana',
      es: 'Presbiteriana',
      ru: 'Пресвитерианская',
      pl: 'Prezbiteriańskie',
      pt: 'Presbiteriana'
    },
    aliases: [
      'presbiteriánus', 'presbyterian', 'presbyterianisch', 'prezbiteriańskie', 'presbiteriana',
      'presbiteriano', 'presbytérienne', 'presbytérien', 'пресвитерианская'
    ]
  },
  {
    id: 'muslim',
    labels: {
      hu: 'Muszlim',
      en: 'Muslim',
      de: 'Muslimisch',
      fr: 'Musulmane',
      it: 'Musulmana',
      es: 'Musulmana',
      ru: 'Мусульманская',
      pl: 'Muzułmańskie',
      pt: 'Muçulmana'
    },
    aliases: [
      'muszlim', 'mohamedán', 'iszlám', 'muzulmán', 'muslim', 'moslem', 'islam', 'islamic', 'muslimisch',
      'islamisch', 'muzułmańskie', 'muzułmanin', 'musulmana', 'musulmano', 'musulmán', 'musulmane',
      'musulman', 'muçulmana', 'muçulmano', 'мусульманская', 'мусульманин', 'ислам'
    ]
  },
  {
    id: 'none',
    labels: {
      hu: 'Felekezeten kívüli',
      en: 'None',
      de: 'Konfessionslos',
      fr: 'Sans religion',
      it: 'Nessuna religione',
      es: 'Sin religión',
      ru: 'Без религии',
      pl: 'Bezwyznaniowe',
      pt: 'Sem religião'
    },
    // Only explicit "no religion" wordings — a bare "nincs" / "-" may just as
    // well mean "not recorded", which is not the same fact.
    aliases: [
      'felekezeten kívüli', 'felekezet nélküli', 'vallástalan', 'vallás nélküli', 'none', 'no religion',
      'non-religious', 'irreligious', 'konfessionslos', 'ohne konfession', 'ohne religion', 'bezwyznaniowe',
      'bezwyznaniowy', 'nessuna religione', 'sin religión', 'sans religion', 'sem religião', 'без религии'
    ]
  }
]

const LETTER_FOLD: Record<string, string> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ı: 'i'
}

/** Words that only say "this is a religion" and carry no denomination. */
const FILLER = new Set([
  'vallasu', 'vallas', 'vallasa', 'vallasuak', 'hitu', 'felekezet', 'felekezetu', 'egyhaz', 'egyhazi',
  'religion', 'religious', 'church', 'faith', 'denomination', 'kirche', 'konfession', 'glaube', 'glaubens',
  'eglise', 'chiesa', 'iglesia', 'igreja', 'kosciol', 'wyznanie', 'wyznania', 'церковь', 'вероисповедание'
])

/** "Without": once the filler is gone these would be all that is left of "no
 *  religion" / "felekezet nélküli", so the filler stays in those values. */
const NEGATION = new Set(['no', 'non', 'not', 'without', 'sin', 'sans', 'ohne', 'sem', 'senza', 'bez', 'nelkuli', 'без'])

/**
 * Comparable form of a religion value: lower case, no accents, no punctuation
 * or spaces, filler words dropped. "Róm. Kat. vallású" → "romkat".
 */
export function religionFold(value: string): string {
  const tokens = value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[ßæœøłđðþı]/g, (c) => LETTER_FOLD[c] ?? c)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  const kept = tokens.filter((t) => !FILLER.has(t))
  if (kept.length && kept.every((t) => NEGATION.has(t))) return tokens.join('')
  return kept.join('')
}

/** Folded alias → concept, built once. A colliding alias keeps its first owner. */
const ALIAS_INDEX: Map<string, ReligionConceptId> = (() => {
  const m = new Map<string, ReligionConceptId>()
  for (const c of CONCEPTS) {
    for (const a of [...c.aliases, ...Object.values(c.labels)]) {
      const f = religionFold(a)
      if (f && !m.has(f)) m.set(f, c.id)
    }
  }
  return m
})()

/** True when `a` and `b` are at most one insertion, deletion or substitution apart. */
export function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true
  const la = a.length
  const lb = b.length
  if (Math.abs(la - lb) > 1) return false
  if (la === lb) {
    let diff = 0
    for (let i = 0; i < la; i++) if (a[i] !== b[i] && ++diff > 1) return false
    return true
  }
  const [s, l] = la < lb ? [a, b] : [b, a]
  let i = 0
  let j = 0
  let skipped = false
  while (i < s.length && j < l.length) {
    if (s[i] === l[j]) {
      i++
      j++
    } else {
      if (skipped) return false
      skipped = true
      j++
    }
  }
  return true
}

/** Below this folded length a one-letter difference is too likely to be a
 *  different word ("ref" vs "rk") to call it a typo. */
const TYPO_MIN_LENGTH = 8

/**
 * Which denomination a free-text religion value names, or null when the
 * dictionary does not know it. `typo` marks a match that needed the one-letter
 * tolerance ("Római katoikus").
 */
export function religionConceptOf(value: string): { id: ReligionConceptId; typo: boolean } | null {
  const f = religionFold(value)
  if (!f) return null
  const exact = ALIAS_INDEX.get(f)
  if (exact) return { id: exact, typo: false }
  if (f.length < TYPO_MIN_LENGTH) return null
  let found: ReligionConceptId | null = null
  for (const [alias, id] of ALIAS_INDEX) {
    if (alias.length < TYPO_MIN_LENGTH || !withinOneEdit(f, alias)) continue
    if (found && found !== id) return null // ambiguous: close to two denominations
    found = id
  }
  return found ? { id: found, typo: true } : null
}

/** The denomination's name in the UI language (English when unsupported). */
export function religionLabel(id: ReligionConceptId, lang: string): string {
  const c = CONCEPTS.find((x) => x.id === id)
  if (!c) return id
  const l = (lang || 'en').slice(0, 2) as Lang
  return c.labels[l] ?? c.labels.en
}
