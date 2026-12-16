/**
 * GEDCOM character sets. A .ged file is a byte stream whose encoding is declared
 * in its header (`1 CHAR …`) — and quite often declared wrongly. Older programs
 * (GenoPro, PAF, Legacy, Ahnenblatt …) write ANSEL, the GEDCOM 5.5 default, in
 * which an accent is a separate byte placed BEFORE its letter (0xE2 + "a" = "á");
 * others write the Windows / DOS / Mac code page of the machine. Reading such a
 * file as UTF-8 turned every accented letter into "�" ("Benk�o") or, when an
 * exporter wrapped the ANSEL bytes into UTF-8, into "Mâarta".
 *
 * This module finds the real encoding from the bytes (BOM, header, UTF-8
 * validity, how well ANSEL accents compose, how plausible a code page reads) and
 * decodes the file. Pure and DOM-free: the browser webapp runs the same code, and
 * the code-page tables are built in so Electron, browsers and tests agree.
 */
import type { GedcomEncoding } from '@shared/gedcomEncodings'

export type SingleByteEncoding =
  | 'windows-1250'
  | 'windows-1252'
  | 'windows-1251'
  | 'iso-8859-2'
  | 'cp852'
  | 'cp850'
  | 'cp437'
  | 'cp866'
  | 'macintosh'

export interface GedcomEncodingGuess {
  encoding: GedcomEncoding
  /** The header's `1 CHAR` value as written (null when the file has none). */
  declared: string | null
  /** true = unambiguous (BOM, valid UTF-8, plain ASCII) — no need to ask. */
  confident: boolean
}

/* Generated from Python's codecs (0x80-0xFF); undefined bytes keep their C1 code point. */
const HIGH: Record<SingleByteEncoding, string> = {
  'windows-1250': "\u20ac\u0081\u201a\u0083\u201e\u2026\u2020\u2021\u0088\u2030\u0160\u2039\u015a\u0164\u017d\u0179\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u0098\u2122\u0161\u203a\u015b\u0165\u017e\u017a\u00a0\u02c7\u02d8\u0141\u00a4\u0104\u00a6\u00a7\u00a8\u00a9\u015e\u00ab\u00ac\u00ad\u00ae\u017b\u00b0\u00b1\u02db\u0142\u00b4\u00b5\u00b6\u00b7\u00b8\u0105\u015f\u00bb\u013d\u02dd\u013e\u017c\u0154\u00c1\u00c2\u0102\u00c4\u0139\u0106\u00c7\u010c\u00c9\u0118\u00cb\u011a\u00cd\u00ce\u010e\u0110\u0143\u0147\u00d3\u00d4\u0150\u00d6\u00d7\u0158\u016e\u00da\u0170\u00dc\u00dd\u0162\u00df\u0155\u00e1\u00e2\u0103\u00e4\u013a\u0107\u00e7\u010d\u00e9\u0119\u00eb\u011b\u00ed\u00ee\u010f\u0111\u0144\u0148\u00f3\u00f4\u0151\u00f6\u00f7\u0159\u016f\u00fa\u0171\u00fc\u00fd\u0163\u02d9",
  'windows-1252': "\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178\u00a0\u00a1\u00a2\u00a3\u00a4\u00a5\u00a6\u00a7\u00a8\u00a9\u00aa\u00ab\u00ac\u00ad\u00ae\u00af\u00b0\u00b1\u00b2\u00b3\u00b4\u00b5\u00b6\u00b7\u00b8\u00b9\u00ba\u00bb\u00bc\u00bd\u00be\u00bf\u00c0\u00c1\u00c2\u00c3\u00c4\u00c5\u00c6\u00c7\u00c8\u00c9\u00ca\u00cb\u00cc\u00cd\u00ce\u00cf\u00d0\u00d1\u00d2\u00d3\u00d4\u00d5\u00d6\u00d7\u00d8\u00d9\u00da\u00db\u00dc\u00dd\u00de\u00df\u00e0\u00e1\u00e2\u00e3\u00e4\u00e5\u00e6\u00e7\u00e8\u00e9\u00ea\u00eb\u00ec\u00ed\u00ee\u00ef\u00f0\u00f1\u00f2\u00f3\u00f4\u00f5\u00f6\u00f7\u00f8\u00f9\u00fa\u00fb\u00fc\u00fd\u00fe\u00ff",
  'windows-1251': "\u0402\u0403\u201a\u0453\u201e\u2026\u2020\u2021\u20ac\u2030\u0409\u2039\u040a\u040c\u040b\u040f\u0452\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u0098\u2122\u0459\u203a\u045a\u045c\u045b\u045f\u00a0\u040e\u045e\u0408\u00a4\u0490\u00a6\u00a7\u0401\u00a9\u0404\u00ab\u00ac\u00ad\u00ae\u0407\u00b0\u00b1\u0406\u0456\u0491\u00b5\u00b6\u00b7\u0451\u2116\u0454\u00bb\u0458\u0405\u0455\u0457\u0410\u0411\u0412\u0413\u0414\u0415\u0416\u0417\u0418\u0419\u041a\u041b\u041c\u041d\u041e\u041f\u0420\u0421\u0422\u0423\u0424\u0425\u0426\u0427\u0428\u0429\u042a\u042b\u042c\u042d\u042e\u042f\u0430\u0431\u0432\u0433\u0434\u0435\u0436\u0437\u0438\u0439\u043a\u043b\u043c\u043d\u043e\u043f\u0440\u0441\u0442\u0443\u0444\u0445\u0446\u0447\u0448\u0449\u044a\u044b\u044c\u044d\u044e\u044f",
  'iso-8859-2': "\u0080\u0081\u0082\u0083\u0084\u0085\u0086\u0087\u0088\u0089\u008a\u008b\u008c\u008d\u008e\u008f\u0090\u0091\u0092\u0093\u0094\u0095\u0096\u0097\u0098\u0099\u009a\u009b\u009c\u009d\u009e\u009f\u00a0\u0104\u02d8\u0141\u00a4\u013d\u015a\u00a7\u00a8\u0160\u015e\u0164\u0179\u00ad\u017d\u017b\u00b0\u0105\u02db\u0142\u00b4\u013e\u015b\u02c7\u00b8\u0161\u015f\u0165\u017a\u02dd\u017e\u017c\u0154\u00c1\u00c2\u0102\u00c4\u0139\u0106\u00c7\u010c\u00c9\u0118\u00cb\u011a\u00cd\u00ce\u010e\u0110\u0143\u0147\u00d3\u00d4\u0150\u00d6\u00d7\u0158\u016e\u00da\u0170\u00dc\u00dd\u0162\u00df\u0155\u00e1\u00e2\u0103\u00e4\u013a\u0107\u00e7\u010d\u00e9\u0119\u00eb\u011b\u00ed\u00ee\u010f\u0111\u0144\u0148\u00f3\u00f4\u0151\u00f6\u00f7\u0159\u016f\u00fa\u0171\u00fc\u00fd\u0163\u02d9",
  'cp852': "\u00c7\u00fc\u00e9\u00e2\u00e4\u016f\u0107\u00e7\u0142\u00eb\u0150\u0151\u00ee\u0179\u00c4\u0106\u00c9\u0139\u013a\u00f4\u00f6\u013d\u013e\u015a\u015b\u00d6\u00dc\u0164\u0165\u0141\u00d7\u010d\u00e1\u00ed\u00f3\u00fa\u0104\u0105\u017d\u017e\u0118\u0119\u00ac\u017a\u010c\u015f\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u00c1\u00c2\u011a\u015e\u2563\u2551\u2557\u255d\u017b\u017c\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u0102\u0103\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u00a4\u0111\u0110\u010e\u00cb\u010f\u0147\u00cd\u00ce\u011b\u2518\u250c\u2588\u2584\u0162\u016e\u2580\u00d3\u00df\u00d4\u0143\u0144\u0148\u0160\u0161\u0154\u00da\u0155\u0170\u00fd\u00dd\u0163\u00b4\u00ad\u02dd\u02db\u02c7\u02d8\u00a7\u00f7\u00b8\u00b0\u00a8\u02d9\u0171\u0158\u0159\u25a0\u00a0",
  'cp850': "\u00c7\u00fc\u00e9\u00e2\u00e4\u00e0\u00e5\u00e7\u00ea\u00eb\u00e8\u00ef\u00ee\u00ec\u00c4\u00c5\u00c9\u00e6\u00c6\u00f4\u00f6\u00f2\u00fb\u00f9\u00ff\u00d6\u00dc\u00f8\u00a3\u00d8\u00d7\u0192\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u00aa\u00ba\u00bf\u00ae\u00ac\u00bd\u00bc\u00a1\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u00c1\u00c2\u00c0\u00a9\u2563\u2551\u2557\u255d\u00a2\u00a5\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u00e3\u00c3\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u00a4\u00f0\u00d0\u00ca\u00cb\u00c8\u0131\u00cd\u00ce\u00cf\u2518\u250c\u2588\u2584\u00a6\u00cc\u2580\u00d3\u00df\u00d4\u00d2\u00f5\u00d5\u00b5\u00fe\u00de\u00da\u00db\u00d9\u00fd\u00dd\u00af\u00b4\u00ad\u00b1\u2017\u00be\u00b6\u00a7\u00f7\u00b8\u00b0\u00a8\u00b7\u00b9\u00b3\u00b2\u25a0\u00a0",
  'cp437': "\u00c7\u00fc\u00e9\u00e2\u00e4\u00e0\u00e5\u00e7\u00ea\u00eb\u00e8\u00ef\u00ee\u00ec\u00c4\u00c5\u00c9\u00e6\u00c6\u00f4\u00f6\u00f2\u00fb\u00f9\u00ff\u00d6\u00dc\u00a2\u00a3\u00a5\u20a7\u0192\u00e1\u00ed\u00f3\u00fa\u00f1\u00d1\u00aa\u00ba\u00bf\u2310\u00ac\u00bd\u00bc\u00a1\u00ab\u00bb\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255d\u255c\u255b\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u255e\u255f\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256b\u256a\u2518\u250c\u2588\u2584\u258c\u2590\u2580\u03b1\u00df\u0393\u03c0\u03a3\u03c3\u00b5\u03c4\u03a6\u0398\u03a9\u03b4\u221e\u03c6\u03b5\u2229\u2261\u00b1\u2265\u2264\u2320\u2321\u00f7\u2248\u00b0\u2219\u00b7\u221a\u207f\u00b2\u25a0\u00a0",
  'cp866': "\u0410\u0411\u0412\u0413\u0414\u0415\u0416\u0417\u0418\u0419\u041a\u041b\u041c\u041d\u041e\u041f\u0420\u0421\u0422\u0423\u0424\u0425\u0426\u0427\u0428\u0429\u042a\u042b\u042c\u042d\u042e\u042f\u0430\u0431\u0432\u0433\u0434\u0435\u0436\u0437\u0438\u0439\u043a\u043b\u043c\u043d\u043e\u043f\u2591\u2592\u2593\u2502\u2524\u2561\u2562\u2556\u2555\u2563\u2551\u2557\u255d\u255c\u255b\u2510\u2514\u2534\u252c\u251c\u2500\u253c\u255e\u255f\u255a\u2554\u2569\u2566\u2560\u2550\u256c\u2567\u2568\u2564\u2565\u2559\u2558\u2552\u2553\u256b\u256a\u2518\u250c\u2588\u2584\u258c\u2590\u2580\u0440\u0441\u0442\u0443\u0444\u0445\u0446\u0447\u0448\u0449\u044a\u044b\u044c\u044d\u044e\u044f\u0401\u0451\u0404\u0454\u0407\u0457\u040e\u045e\u00b0\u2219\u00b7\u221a\u2116\u00a4\u25a0\u00a0",
  'macintosh': "\u00c4\u00c5\u00c7\u00c9\u00d1\u00d6\u00dc\u00e1\u00e0\u00e2\u00e4\u00e3\u00e5\u00e7\u00e9\u00e8\u00ea\u00eb\u00ed\u00ec\u00ee\u00ef\u00f1\u00f3\u00f2\u00f4\u00f6\u00f5\u00fa\u00f9\u00fb\u00fc\u2020\u00b0\u00a2\u00a3\u00a7\u2022\u00b6\u00df\u00ae\u00a9\u2122\u00b4\u00a8\u2260\u00c6\u00d8\u221e\u00b1\u2264\u2265\u00a5\u00b5\u2202\u2211\u220f\u03c0\u222b\u00aa\u00ba\u03a9\u00e6\u00f8\u00bf\u00a1\u00ac\u221a\u0192\u2248\u2206\u00ab\u00bb\u2026\u00a0\u00c0\u00c3\u00d5\u0152\u0153\u2013\u2014\u201c\u201d\u2018\u2019\u00f7\u25ca\u00ff\u0178\u2044\u20ac\u2039\u203a\ufb01\ufb02\u2021\u00b7\u201a\u201e\u2030\u00c2\u00ca\u00c1\u00cb\u00c8\u00cd\u00ce\u00cf\u00cc\u00d3\u00d4\uf8ff\u00d2\u00da\u00db\u00d9\u0131\u02c6\u02dc\u00af\u02d8\u02d9\u02da\u00b8\u02dd\u02db\u02c7",
}

const SB_TABLES = new Map<SingleByteEncoding, Uint16Array>()
function sbTable(enc: SingleByteEncoding): Uint16Array {
  let t = SB_TABLES.get(enc)
  if (!t) {
    t = new Uint16Array(256)
    const high = HIGH[enc]
    for (let i = 0; i < 128; i++) {
      t[i] = i
      t[128 + i] = high.charCodeAt(i)
    }
    SB_TABLES.set(enc, t)
  }
  return t
}

function codesToString(codes: Uint16Array): string {
  let out = ''
  const CHUNK = 0x4000
  for (let i = 0; i < codes.length; i += CHUNK) {
    out += String.fromCharCode.apply(null, codes.subarray(i, i + CHUNK) as unknown as number[])
  }
  return out
}

function decodeSingleByte(bytes: Uint8Array, enc: SingleByteEncoding): string {
  const t = sbTable(enc)
  const codes = new Uint16Array(bytes.length)
  for (let i = 0; i < bytes.length; i++) codes[i] = t[bytes[i]]
  return codesToString(codes)
}

// ---- UTF-8 / UTF-16 ----------------------------------------------------------

function decodeUtf8(bytes: Uint8Array): string {
  const text = new TextDecoder('utf-8').decode(bytes)
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

/** Strict UTF-8 validation (no overlongs, no surrogates, no truncated tail). */
export function isValidUtf8(b: Uint8Array): boolean {
  const n = b.length
  let i = 0
  while (i < n) {
    const c = b[i]
    if (c < 0x80) {
      i++
      continue
    }
    let need: number
    let min: number
    let cp: number
    if (c >= 0xc2 && c <= 0xdf) {
      need = 1
      min = 0x80
      cp = c & 0x1f
    } else if (c >= 0xe0 && c <= 0xef) {
      need = 2
      min = 0x800
      cp = c & 0x0f
    } else if (c >= 0xf0 && c <= 0xf4) {
      need = 3
      min = 0x10000
      cp = c & 0x07
    } else return false
    if (i + need >= n) return false
    for (let k = 1; k <= need; k++) {
      const cc = b[i + k]
      if ((cc & 0xc0) !== 0x80) return false
      cp = (cp << 6) | (cc & 0x3f)
    }
    if (cp < min || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return false
    i += need + 1
  }
  return true
}

function decodeUtf16(bytes: Uint8Array, le: boolean): string {
  let start = 0
  if (bytes.length >= 2 && ((le && bytes[0] === 0xff && bytes[1] === 0xfe) || (!le && bytes[0] === 0xfe && bytes[1] === 0xff))) {
    start = 2
  }
  const n = (bytes.length - start) >> 1
  const codes = new Uint16Array(n)
  for (let i = 0; i < n; i++) {
    const a = bytes[start + 2 * i]
    const b = bytes[start + 2 * i + 1]
    codes[i] = le ? a | (b << 8) : (a << 8) | b
  }
  return codesToString(codes)
}

/** UTF-16 by BOM, or — without one — by the NUL next to the "0" of "0 HEAD". */
function utf16Kind(b: Uint8Array): 'le' | 'be' | null {
  if (b.length < 2) return null
  if (b[0] === 0xff && b[1] === 0xfe) return 'le'
  if (b[0] === 0xfe && b[1] === 0xff) return 'be'
  if (b[0] === 0x30 && b[1] === 0x00) return 'le'
  if (b[0] === 0x00 && b[1] === 0x30) return 'be'
  return null
}

// ---- ANSEL (ANSI Z39.47 + the GEDCOM 5.5 extensions) --------------------------

const ANSEL_SPECIAL: Record<number, string> = {
  0x88: '', // MARC non-sort begin / end markers
  0x89: '',
  0x8d: '‍',
  0x8e: '‌',
  0xa1: 'Ł', // Ł
  0xa2: 'Ø', // Ø
  0xa3: 'Đ', // Đ
  0xa4: 'Þ', // Þ
  0xa5: 'Æ', // Æ
  0xa6: 'Œ', // Œ
  0xa7: 'ʹ', // soft sign
  0xa8: '·', // middle dot
  0xa9: '♭', // musical flat
  0xaa: '®', // ®
  0xab: '±', // ±
  0xac: 'Ơ', // Ơ
  0xad: 'Ư', // Ư
  0xae: 'ʼ', // alif
  0xb0: 'ʻ', // ayn
  0xb1: 'ł', // ł
  0xb2: 'ø', // ø
  0xb3: 'đ', // đ
  0xb4: 'þ', // þ
  0xb5: 'æ', // æ
  0xb6: 'œ', // œ
  0xb7: 'ʺ', // hard sign
  0xb8: 'ı', // dotless i
  0xb9: '£', // £
  0xba: 'ð', // ð
  0xbc: 'ơ', // ơ
  0xbd: 'ư', // ư
  0xbe: '□', // GEDCOM: empty box
  0xbf: '■', // GEDCOM: black box
  0xc0: '°', // °
  0xc1: 'ℓ', // script l
  0xc2: '℗', // sound recording copyright
  0xc3: '©', // ©
  0xc4: '♯', // musical sharp
  0xc5: '¿', // ¿
  0xc6: '¡', // ¡
  0xc7: 'ß', // ß (MARC-8)
  0xc8: '€', // € (MARC-8)
  0xcd: 'e', // GEDCOM: midline e
  0xce: 'o', // GEDCOM: midline o
  0xcf: 'ß' // GEDCOM: es-zet
}

/** Combining accents — in ANSEL they come BEFORE the letter they sit on. */
const ANSEL_MARK: Record<number, string> = {
  0xe0: '̉', // hook above
  0xe1: '̀', // grave
  0xe2: '́', // acute
  0xe3: '̂', // circumflex
  0xe4: '̃', // tilde
  0xe5: '̄', // macron
  0xe6: '̆', // breve
  0xe7: '̇', // dot above
  0xe8: '̈', // umlaut / diaeresis
  0xe9: '̌', // caron (hacek)
  0xea: '̊', // ring above
  0xeb: '︠', // ligature, left half
  0xec: '︡', // ligature, right half
  0xed: '̕', // comma above right
  0xee: '̋', // double acute (ő, ű)
  0xef: '̐', // candrabindu
  0xf0: '̧', // cedilla
  0xf1: '̨', // ogonek
  0xf2: '̣', // dot below
  0xf3: '̤', // diaeresis below
  0xf4: '̥', // ring below
  0xf5: '̳', // double low line
  0xf6: '̲', // low line
  0xf7: '̦', // comma below
  0xf8: '̜', // left half ring below
  0xf9: '̮', // breve below
  0xfa: '︢', // double tilde, left half
  0xfb: '︣', // double tilde, right half
  0xfc: '̸', // GEDCOM: slash through the letter
  0xfe: '̓' // comma above
}

const MARK_RE = /[̀-ͯ︠-︣]/g

interface AnselStats {
  /** Accent bytes seen. */
  marks: number
  /** …of which merged with their letter into one precomposed character. */
  composed: number
  /** Bytes ANSEL does not define. */
  invalid: number
}

function decodeAnsel(bytes: ArrayLike<number>, stats?: AnselStats): string {
  let buf = new Uint16Array(bytes.length + 16)
  let len = 0
  const push = (s: string): void => {
    if (len + s.length > buf.length) {
      const nb = new Uint16Array(buf.length * 2 + s.length)
      nb.set(buf.subarray(0, len))
      buf = nb
    }
    for (let k = 0; k < s.length; k++) buf[len++] = s.charCodeAt(k)
  }
  let marks = ''
  let markCount = 0
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]
    const mark = b >= 0xe0 ? ANSEL_MARK[b] : undefined
    if (mark !== undefined) {
      marks += mark
      markCount++
      continue
    }
    let base: string
    if (b < 0x80) base = String.fromCharCode(b)
    else {
      const sp = ANSEL_SPECIAL[b]
      if (sp === undefined) {
        base = '�'
        if (stats) stats.invalid++
      } else base = sp
    }
    if (!marks) {
      push(base)
      continue
    }
    if (base === '') continue // a dropped marker: the accent waits for the real letter
    if (stats) stats.marks += markCount
    if (b === 0x0a || b === 0x0d) {
      // never put an accent on a line break
      push(marks)
      push(base)
    } else {
      const composed = (base + marks).normalize('NFC')
      if (stats) stats.composed += Math.max(0, markCount - (composed.match(MARK_RE)?.length ?? 0))
      push(composed)
    }
    marks = ''
    markCount = 0
  }
  if (marks) {
    if (stats) stats.marks += markCount
    push(marks)
  }
  return codesToString(buf.subarray(0, len))
}

/** CP1252 text → its bytes (null if a character has no CP1252 byte). */
let CP1252_REVERSE: Map<number, number> | null = null
function toCp1252Bytes(text: string): Uint8Array | null {
  if (!CP1252_REVERSE) {
    CP1252_REVERSE = new Map()
    const hi = HIGH['windows-1252']
    for (let i = 0; i < 128; i++) {
      const c = hi.charCodeAt(i)
      if (c >= 0x100) CP1252_REVERSE.set(c, 0x80 + i)
    }
  }
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c < 0x100) out[i] = c
    else {
      const b = CP1252_REVERSE.get(c)
      if (b === undefined) return null
      out[i] = b
    }
  }
  return out
}

/** UTF-8 text whose characters are really ANSEL bytes, one by one (an exporter
 *  wrote ANSEL through a Latin-1/CP1252 → UTF-8 writer: "M" "â" "a" "rta").
 *  Line by line, so a line holding genuine non-Latin text stays as it is. */
function decodeAnselInUtf8(text: string, stats?: AnselStats): string {
  return text
    .split(/(\r\n|\r|\n)/)
    .map((part) => {
      if (!/[^\x00-\x7f]/.test(part)) return part
      const raw = toCp1252Bytes(part)
      return raw ? decodeAnsel(raw, stats) : part
    })
    .join('')
}

// ---- Header & detection ------------------------------------------------------

/** The header's `1 CHAR` value (e.g. "ANSEL", "UTF-8", "ANSI"), or null. */
export function declaredCharset(bytes: Uint8Array): string | null {
  const u16 = utf16Kind(bytes)
  const head = u16
    ? decodeUtf16(bytes.subarray(0, 16384), u16 === 'le')
    : decodeSingleByte(bytes.subarray(0, 65536), 'windows-1252')
  const lines = head.split(/\r\n|\r|\n/)
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].replace(/^[﻿ï»¿]+/, '').trim()
    if (i > 0 && /^0\s/.test(l)) break // the HEAD record is over
    const m = /^1\s+CHAR(?:SET)?\s+(.+)$/i.exec(l)
    if (m) return m[1].trim() || null
  }
  return null
}

type Family = 'utf8' | 'utf16' | 'ansel' | 'ansi' | 'cp1250' | 'cp1251' | 'latin2' | 'dos' | 'mac'

function charsetFamily(declared: string | null): Family | null {
  if (!declared) return null
  const v = declared.toUpperCase().replace(/[\s_]/g, '')
  if (/^UTF-?8$/.test(v)) return 'utf8'
  if (v === 'UNICODE' || /^UTF-?16/.test(v) || /^UCS-?2/.test(v)) return 'utf16'
  if (v === 'ANSEL') return 'ansel'
  if (/^(WINDOWS-?1250|CP-?1250|MS-?EE)$/.test(v)) return 'cp1250'
  if (/^(WINDOWS-?1251|CP-?1251)$/.test(v)) return 'cp1251'
  if (/^(ISO-?8859-?2|LATIN-?2)$/.test(v)) return 'latin2'
  if (/^(IBMPC|IBM-?PC|IBM|DOS|MS-?DOS|CP-?437|CP-?850|CP-?852|CP-?866|OEM)$/.test(v)) return 'dos'
  if (/^(MAC|MACINTOSH|MAC-?ROMAN|APPLE)$/.test(v)) return 'mac'
  if (/^(ANSI|ASCII|WINDOWS|IBMWINDOWS|WINDOWS-?1252|CP-?1252|ISO-?8859-?1|LATIN-?1)$/.test(v)) return 'ansi'
  return null
}

const ALL_SB: SingleByteEncoding[] = [
  'windows-1252',
  'windows-1250',
  'windows-1251',
  'iso-8859-2',
  'cp850',
  'cp852',
  'cp437',
  'cp866',
  'macintosh'
]

/** Candidate code pages, the declared family first (it wins every tie). */
function codePageOrder(fam: Family | null): SingleByteEncoding[] {
  const first: SingleByteEncoding[] =
    fam === 'cp1250'
      ? ['windows-1250']
      : fam === 'cp1251'
        ? ['windows-1251']
        : fam === 'latin2'
        ? ['iso-8859-2', 'windows-1250']
        : fam === 'dos'
          ? ['cp852', 'cp850', 'cp437', 'cp866']
          : fam === 'mac'
            ? ['macintosh']
            : []
  return [...first, ...ALL_SB.filter((e) => !first.includes(e))]
}

const LETTER = /\p{L}/u
const LATIN = /\p{Script=Latin}/u
/** Letters that are almost always a wrong guess in a family tree ("Kovács Õdön"). */
const RARE = new Set('õÕûÛŕŔĺĹţŢþÞðÐăĂďĎľĽıŭŬ'.split(''))
const isLetter = (ch: string | undefined): boolean => !!ch && LETTER.test(ch)
/** A neighbouring letter of the OTHER script (Latin vs. Cyrillic/Greek …). */
const otherScript = (ch: string | undefined, latin: boolean): boolean => isLetter(ch) && LATIN.test(ch!) !== latin
/** An accented (non-ASCII) Latin letter. */
const highLatin = (ch: string | undefined): boolean =>
  !!ch && ch.charCodeAt(0) >= 0x80 && LETTER.test(ch) && LATIN.test(ch)

/** How implausible a decoded text reads: control characters, stray accents,
 *  symbols glued to words, letters of another script inside a word ("Szхke"),
 *  runs of accented Latin letters ("Èâàíîâ" — Cyrillic read as Latin), rare
 *  letters. The right code page scores (near) zero. */
function implausibility(text: string): number {
  let p = 0
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c < 0x80) continue
    if (c === 0xfffd || c <= 0x9f) {
      p += 6
      continue
    }
    if ((c >= 0x300 && c <= 0x36f) || (c >= 0xfe20 && c <= 0xfe23)) {
      p += 3 // an accent that found no letter
      continue
    }
    const ch = text[i]
    const prev = text[i - 1]
    const next = text[i + 1]
    if (!LETTER.test(ch)) {
      p += isLetter(prev) || isLetter(next) ? 4 : 0.5
      continue
    }
    const latin = LATIN.test(ch)
    if (otherScript(prev, latin) || otherScript(next, latin)) {
      p += 4
      continue
    }
    if (latin && highLatin(prev) && highLatin(next)) p += 3
    if (RARE.has(ch)) p += 2
  }
  return p
}

interface ByteLine {
  tag: string
  bytes: Uint8Array
}

/** Lines holding at least one non-ASCII byte (the only ones that tell encodings
 *  apart), up to a count/size budget so big files stay fast. */
function nonAsciiLines(bytes: Uint8Array, maxLines: number, maxBytes: number): ByteLine[] {
  const out: ByteLine[] = []
  let total = 0
  let start = 0
  let high = false
  for (let i = 0; i <= bytes.length; i++) {
    const b = i < bytes.length ? bytes[i] : 0x0a
    if (b === 0x0a || b === 0x0d) {
      if (high && i > start) {
        const line = bytes.subarray(start, i)
        let prefix = ''
        for (let k = 0; k < Math.min(line.length, 48) && line[k] < 0x80; k++) prefix += String.fromCharCode(line[k])
        const m = /^\s*\d+\s+(?:@[^@]*@\s+)?([A-Za-z0-9_]+)/.exec(prefix)
        out.push({ tag: m ? m[1].toUpperCase() : '', bytes: line })
        total += line.length
        if (out.length >= maxLines || total >= maxBytes) break
      }
      start = i + 1
      high = false
    } else if (b >= 0x80) high = true
  }
  return out
}

function joinLines(lines: ByteLine[]): Uint8Array {
  const total = lines.reduce((n, l) => n + l.bytes.length + 1, 0)
  const out = new Uint8Array(total)
  let o = 0
  for (const l of lines) {
    out.set(l.bytes, o)
    o += l.bytes.length
    out[o++] = 0x0a
  }
  return out
}

/** Accents ANSEL-style (before the letter) that compose ≥ 85% of the time —
 *  random code-page text almost never does that. */
function strongAnsel(st: AnselStats): boolean {
  return st.marks >= 2 && st.invalid === 0 && st.composed / st.marks >= 0.85
}

/** Detects the encoding of a GEDCOM file from its bytes. */
export function detectGedcomEncoding(bytes: Uint8Array): GedcomEncodingGuess {
  const declared = declaredCharset(bytes)
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { encoding: 'utf-8', declared, confident: true }
  }
  const u16 = utf16Kind(bytes)
  if (u16) return { encoding: u16 === 'le' ? 'utf-16le' : 'utf-16be', declared, confident: true }

  const fam = charsetFamily(declared)
  const lines = nonAsciiLines(bytes, 4000, 512 * 1024)
  if (!lines.length) return { encoding: 'utf-8', declared, confident: true } // plain ASCII

  if (isValidUtf8(bytes)) {
    if (fam === 'ansel') {
      const st: AnselStats = { marks: 0, composed: 0, invalid: 0 }
      for (const l of lines) decodeAnselInUtf8(decodeUtf8(l.bytes), st)
      if (strongAnsel(st)) return { encoding: 'ansel-utf8', declared, confident: false }
    }
    return { encoding: 'utf-8', declared, confident: true }
  }

  // Legacy 8-bit text.
  const sample = joinLines(lines)
  const st: AnselStats = { marks: 0, composed: 0, invalid: 0 }
  const anselScore = implausibility(decodeAnsel(sample, st)) + 3 * (st.marks - st.composed)
  let best: SingleByteEncoding = 'windows-1252'
  let bestScore = Infinity
  for (const enc of codePageOrder(fam)) {
    const s = implausibility(decodeSingleByte(sample, enc))
    if (s < bestScore) {
      best = enc
      bestScore = s
    }
  }
  if (strongAnsel(st) || (fam === 'ansel' && anselScore <= bestScore)) {
    return { encoding: 'ansel', declared, confident: false }
  }
  return { encoding: best, declared, confident: false }
}

/** Decodes the bytes as the given encoding. */
export function decodeGedcomAs(bytes: Uint8Array, enc: GedcomEncoding): string {
  switch (enc) {
    case 'utf-8':
      return decodeUtf8(bytes)
    case 'utf-16le':
      return decodeUtf16(bytes, true)
    case 'utf-16be':
      return decodeUtf16(bytes, false)
    case 'ansel':
      return decodeAnsel(bytes)
    case 'ansel-utf8':
      return decodeAnselInUtf8(decodeUtf8(bytes))
    default:
      return decodeSingleByte(bytes, enc)
  }
}

/** Detects (unless `forced`) and decodes a GEDCOM file. */
export function decodeGedcom(
  bytes: Uint8Array,
  forced?: GedcomEncoding | null
): GedcomEncodingGuess & { text: string } {
  const guess: GedcomEncodingGuess = forced
    ? { encoding: forced, declared: declaredCharset(bytes), confident: true }
    : detectGedcomEncoding(bytes)
  return { ...guess, text: decodeGedcomAs(bytes, guess.encoding) }
}

const TAG_RANK: Record<string, number> = { NAME: 0, GIVN: 0, SURN: 0, _MARNM: 0, NICK: 0, PLAC: 1 }

/** A few lines with accented text (names first, then places) decoded as `enc` —
 *  the preview that lets the user see which encoding reads right. */
export function gedcomEncodingSamples(bytes: Uint8Array, enc: GedcomEncoding, max = 8): string[] {
  let texts: { tag: string; text: string }[]
  if (enc === 'utf-16le' || enc === 'utf-16be') {
    texts = decodeUtf16(bytes.subarray(0, 1 << 20), enc === 'utf-16le')
      .split(/\r\n|\r|\n/)
      .filter((l) => /[^\x00-\x7f]/.test(l))
      .slice(0, 400)
      .map((l) => ({ tag: (/^\s*\d+\s+(?:@[^@]*@\s+)?([A-Za-z0-9_]+)/.exec(l)?.[1] ?? '').toUpperCase(), text: l }))
  } else {
    texts = nonAsciiLines(bytes, 400, 64 * 1024).map((l) => ({ tag: l.tag, text: decodeGedcomAs(l.bytes, enc) }))
  }
  texts.sort((a, b) => (TAG_RANK[a.tag] ?? 2) - (TAG_RANK[b.tag] ?? 2))
  const out: string[] = []
  const seen = new Set<string>()
  for (const { text } of texts) {
    const v = text
      .replace(/^\s*\d+\s+(?:@[^@]*@\s+)?[A-Za-z0-9_]+\s?/, '')
      .replace(/\//g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (!v || seen.has(v)) continue
    seen.add(v)
    out.push(v.length > 90 ? `${v.slice(0, 89)}…` : v)
    if (out.length >= max) break
  }
  return out
}
