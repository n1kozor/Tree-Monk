import { describe, expect, it } from 'vitest'
import { decodeGedcom, declaredCharset, detectGedcomEncoding, gedcomEncodingSamples, isValidUtf8 } from '../encoding'

/** Bytes from string parts (ASCII only) and raw byte values. */
function bytes(...parts: (string | number)[]): Uint8Array {
  const out: number[] = []
  for (const p of parts) {
    if (typeof p === 'number') out.push(p)
    else for (const ch of p) out.push(ch.charCodeAt(0))
  }
  return new Uint8Array(out)
}

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s)

/** Encodes Cyrillic text in a single-byte code page (А–я and Ё/ё only). */
function cp(s: string, page: 'windows-1251' | 'cp866'): number[] {
  return [...s].map((ch) => {
    const c = ch.charCodeAt(0)
    if (c < 0x80) return c
    if (page === 'windows-1251') {
      if (c >= 0x410 && c <= 0x44f) return c - 0x410 + 0xc0
      if (c === 0x401) return 0xa8
      if (c === 0x451) return 0xb8
    } else {
      if (c >= 0x410 && c <= 0x43f) return c - 0x410 + 0x80
      if (c >= 0x440 && c <= 0x44f) return c - 0x440 + 0xe0
      if (c === 0x401) return 0xf0
      if (c === 0x451) return 0xf1
    }
    throw new Error(`no ${page} byte for ${ch}`)
  })
}

// "Márta /Kovács/" and "Benkő /Ödön/" the way GenoPro & co. write ANSEL:
// the accent byte BEFORE its letter (0xE2 acute, 0xEE double acute, 0xE8 umlaut).
const ANSEL_FILE = bytes(
  '0 HEAD\r\n1 SOUR GENOPRO\r\n1 CHAR ANSEL\r\n',
  '0 @I1@ INDI\r\n1 NAME M', 0xe2, 'arta /Kov', 0xe2, 'acs/\r\n',
  '0 @I2@ INDI\r\n1 NAME Benk', 0xee, 'o /', 0xe8, 'Od', 0xe8, 'on/\r\n',
  '1 BIRT\r\n2 PLAC ', 0xe2, 'Erd', 0xee, 'od\r\n0 TRLR\r\n'
)

describe('GEDCOM encoding detection', () => {
  it('reads the header CHAR value', () => {
    expect(declaredCharset(ANSEL_FILE)).toBe('ANSEL')
    expect(declaredCharset(bytes('0 HEAD\n1 GEDC\n2 VERS 5.5\n0 @I1@ INDI\n1 CHAR UTF-8\n'))).toBeNull()
  })

  it('decodes ANSEL: accents come before their letter', () => {
    const r = decodeGedcom(ANSEL_FILE)
    expect(r.encoding).toBe('ansel')
    expect(r.confident).toBe(false)
    expect(r.text).toContain('1 NAME Márta /Kovács/')
    expect(r.text).toContain('1 NAME Benkő /Ödön/')
    expect(r.text).toContain('2 PLAC Érdőd')
  })

  it('spots ANSEL even without a CHAR line', () => {
    const noHeader = bytes('0 HEAD\r\n0 @I1@ INDI\r\n1 NAME M', 0xe2, 'arta /Sz', 0xee, 'oke/\r\n1 NOTE R', 0xe8, 'ozsa\r\n')
    expect(detectGedcomEncoding(noHeader).encoding).toBe('ansel')
  })

  it('unwraps ANSEL that an exporter wrapped into UTF-8 ("Mâarta")', () => {
    const wrapped = utf8('0 HEAD\r\n1 CHAR ANSEL\r\n0 @I1@ INDI\r\n1 NAME Mâarta /Kovâacs/\r\n1 NAME Benkîo /èOdèon/\r\n')
    const r = decodeGedcom(wrapped)
    expect(r.encoding).toBe('ansel-utf8')
    expect(r.text).toContain('Márta /Kovács/')
    expect(r.text).toContain('Benkő /Ödön/')
  })

  it('keeps real UTF-8 as UTF-8 even when the header claims something else', () => {
    const r = decodeGedcom(utf8('0 HEAD\n1 CHAR ANSI\n0 @I1@ INDI\n1 NAME Szőke /Fűzér Márta/\n'))
    expect(r).toMatchObject({ encoding: 'utf-8', confident: true })
    expect(r.text).toContain('Szőke /Fűzér Márta/')
    // A real UTF-8 file with a wrong ANSEL header is not mistaken for wrapped ANSEL.
    expect(decodeGedcom(utf8('0 HEAD\n1 CHAR ANSEL\n0 @I1@ INDI\n1 NAME Kovács /Márta/\n1 NAME Péter /Nagy/\n')).encoding).toBe('utf-8')
  })

  it('strips a UTF-8 BOM and treats plain ASCII as UTF-8', () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8('0 HEAD\n1 NAME Ödön\n')])
    const r = decodeGedcom(bom)
    expect(r).toMatchObject({ encoding: 'utf-8', confident: true })
    expect(r.text.startsWith('0 HEAD')).toBe(true)
    expect(detectGedcomEncoding(bytes('0 HEAD\n1 CHAR ANSEL\n0 TRLR\n'))).toMatchObject({ encoding: 'utf-8', confident: true })
  })

  it('reads UTF-16 with a BOM', () => {
    const text = '0 HEAD\r\n1 CHAR UNICODE\r\n0 @I1@ INDI\r\n1 NAME Kovács /Ödön/\r\n'
    const le = new Uint8Array(2 + text.length * 2)
    le[0] = 0xff
    le[1] = 0xfe
    for (let i = 0; i < text.length; i++) {
      le[2 + 2 * i] = text.charCodeAt(i) & 0xff
      le[3 + 2 * i] = text.charCodeAt(i) >> 8
    }
    const r = decodeGedcom(le)
    expect(r.encoding).toBe('utf-16le')
    expect(r.text).toBe(text)
  })

  it('tells Windows-1250 (ő, ű) from Windows-1252', () => {
    const hu = bytes('0 HEAD\r\n1 CHAR ANSI\r\n0 @I1@ INDI\r\n1 NAME Sz', 0xf5, 'ke /F', 0xfb, 'z', 0xe9, 'r/\r\n2 PLAC Gy', 0xf5, 'r\r\n')
    const r = decodeGedcom(hu)
    expect(r.encoding).toBe('windows-1250')
    expect(r.text).toContain('Szőke /Fűzér/')
    const fr = bytes(
      '0 HEAD\r\n1 CHAR ANSI\r\n0 @I1@ INDI\r\n1 NAME Fran', 0xe7, 'ois /M', 0xfc, 'ller/\r\n',
      '1 NAME Andr', 0xe9, ' /L', 0xe0, 'zaro/\r\n2 PLAC Saint-', 0xc9, 'tienne\r\n'
    )
    const f = decodeGedcom(fr)
    expect(f.encoding).toBe('windows-1252')
    expect(f.text).toContain('François /Müller/')
    expect(f.text).toContain('André /Làzaro/')
  })

  it('does not trust a wrong ANSEL header over a plausible code page', () => {
    const lying = bytes('0 HEAD\r\n1 CHAR ANSEL\r\n0 @I1@ INDI\r\n1 NAME M', 0xe1, 'rta /Kov', 0xe1, 'cs/\r\n1 NAME Sz', 0xf5, 'ke /', 0xd6, 'd', 0xf6, 'n/\r\n')
    const r = decodeGedcom(lying)
    expect(r.encoding).toBe('windows-1250')
    expect(r.text).toContain('Márta /Kovács/')
    expect(r.text).toContain('Szőke /Ödön/')
  })

  it('reads DOS code page 852 (IBMPC)', () => {
    const dos = bytes('0 HEAD\r\n1 CHAR IBMPC\r\n0 @I1@ INDI\r\n1 NAME Sz', 0x8b, 'ke /F', 0xfb, 'z', 0x82, 'r/\r\n')
    const r = decodeGedcom(dos)
    expect(r.encoding).toBe('cp852')
    expect(r.text).toContain('Szőke /Fűzér/')
  })

  it('reads Cyrillic code pages (Windows-1251, DOS 866)', () => {
    const name = 'Иван Петрович /Петров/'
    const win = new Uint8Array([...bytes('0 HEAD\r\n1 CHAR ANSI\r\n0 @I1@ INDI\r\n1 NAME '), ...cp(name, 'windows-1251'), 13, 10])
    const r = decodeGedcom(win)
    expect(r.encoding).toBe('windows-1251')
    expect(r.text).toContain(name)
    const dos = new Uint8Array([...bytes('0 HEAD\r\n1 CHAR IBMPC\r\n0 @I1@ INDI\r\n1 NAME '), ...cp(name, 'cp866'), 13, 10])
    const d = decodeGedcom(dos)
    expect(d.encoding).toBe('cp866')
    expect(d.text).toContain(name)
  })

  it('honours a forced encoding', () => {
    const r = decodeGedcom(ANSEL_FILE, 'windows-1252')
    expect(r.encoding).toBe('windows-1252')
    expect(r.text).toContain('Mâarta')
  })

  it('previews accented names (names first) for any encoding', () => {
    expect(gedcomEncodingSamples(ANSEL_FILE, 'ansel')).toEqual(['Márta Kovács', 'Benkő Ödön', 'Érdőd'])
    expect(gedcomEncodingSamples(ANSEL_FILE, 'windows-1252')[0]).toBe('Mâarta Kovâacs')
  })

  it('validates UTF-8 strictly', () => {
    expect(isValidUtf8(utf8('Kovács Ödön'))).toBe(true)
    expect(isValidUtf8(bytes('M', 0xe2, 'arta'))).toBe(false)
    expect(isValidUtf8(bytes(0xc0, 0x80))).toBe(false) // overlong
    expect(isValidUtf8(bytes(0xe2, 0x82))).toBe(false) // truncated
  })
})
