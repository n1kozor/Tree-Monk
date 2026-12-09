/// <reference types="vite/client" />

/**
 * Print typefaces are bundled locally, including Latin Extended and Cyrillic.
 * The same loaded faces are used for canvas measurement, SVG, PDF and PNG.
 */
export const TEMPLATE_FONTS = [
  { id: 'eb-garamond', label: 'EB Garamond', family: 'TreeMonk Template EB Garamond' },
  { id: 'cormorant-garamond', label: 'Cormorant Garamond', family: 'TreeMonk Template Cormorant Garamond' },
  { id: 'libre-baskerville', label: 'Libre Baskerville', family: 'TreeMonk Template Libre Baskerville' },
  { id: 'lora', label: 'Lora', family: 'TreeMonk Template Lora' }
] as const

export type TemplateFontId = (typeof TEMPLATE_FONTS)[number]['id']

interface FontSources {
  regular: () => Promise<{ default: string }>
  bold: () => Promise<{ default: string }>
  license: () => Promise<{ default: string }>
}

const SOURCES: Record<TemplateFontId, FontSources> = {
  'eb-garamond': {
    regular: () => import('../assets/chart-fonts/eb-garamond-v33-latin_latin-ext-regular.woff2?url'),
    bold: () => import('../assets/chart-fonts/eb-garamond-v33-latin_latin-ext-700.woff2?url'),
    license: () => import('../assets/family-templates/fonts/eb-garamond-OFL.txt?raw')
  },
  'cormorant-garamond': {
    regular: () => import('../assets/chart-fonts/cormorant-garamond-v21-latin_latin-ext-regular.woff2?url'),
    bold: () => import('../assets/chart-fonts/cormorant-garamond-v21-latin_latin-ext-700.woff2?url'),
    license: () => import('../assets/family-templates/fonts/cormorant-garamond-OFL.txt?raw')
  },
  'libre-baskerville': {
    regular: () => import('../assets/chart-fonts/libre-baskerville-v24-latin_latin-ext-regular.woff2?url'),
    bold: () => import('../assets/chart-fonts/libre-baskerville-v24-latin_latin-ext-700.woff2?url'),
    license: () => import('../assets/family-templates/fonts/libre-baskerville-OFL.txt?raw')
  },
  lora: {
    regular: () => import('../assets/chart-fonts/lora-v37-latin_latin-ext-regular.woff2?url'),
    bold: () => import('../assets/chart-fonts/lora-v37-latin_latin-ext-700.woff2?url'),
    license: () => import('../assets/family-templates/fonts/lora-OFL.txt?raw')
  }
}

const CYRILLIC = {
  'eb-garamond': {
    basic: () => import('../assets/family-templates/fonts/eb-garamond-v33-cyrillic-variable.woff2?url'),
    extended: () => import('../assets/family-templates/fonts/eb-garamond-v33-cyrillic-ext-variable.woff2?url')
  },
  'cormorant-garamond': {
    basic: () => import('../assets/family-templates/fonts/cormorant-garamond-v21-cyrillic-variable.woff2?url'),
    extended: () => import('../assets/family-templates/fonts/cormorant-garamond-v21-cyrillic-ext-variable.woff2?url')
  },
  lora: {
    basic: () => import('../assets/family-templates/fonts/lora-v37-cyrillic-variable.woff2?url'),
    extended: () => import('../assets/family-templates/fonts/lora-v37-cyrillic-ext-variable.woff2?url')
  }
} as const

// Match the official subsets, without overriding shared Latin combining marks.
const CYRILLIC_RANGE = 'U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116'
const CYRILLIC_EXT_RANGE = 'U+0460-052F,U+1C80-1C8A,U+2DE0-2DFF,U+A640-A69F'

export interface LoadedTemplateFont {
  /** A single family name; quote it when inserting into a CSS font stack. */
  family: string
  /** Self-contained @font-face rules and the complete font license. */
  css: string
}

const loading = new Map<TemplateFontId, Promise<LoadedTemplateFont>>()

async function fontDataUrl(url: string): Promise<string> {
  if (url.startsWith('data:')) return url
  // Vite 5 does not implement ?inline for binary assets. Read the bundled
  // resource explicitly instead of leaking a local URL into a saved document.
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Could not load template font (${response.status})`)
  const blob = new Blob([await response.arrayBuffer()], { type: 'font/woff2' })
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('Could not embed template font'))
    reader.readAsDataURL(blob)
  })
}

/**
 * Call before measuring labels or creating an export. Local bundled font files
 * are converted to data URLs, so saved documents have no external dependencies.
 * Resolves only when both weights and all script subsets are ready. Libre
 * Baskerville has no Cyrillic: its Cyrillic ranges use the bundled Lora faces
 * under the same CSS alias, identically in preview, measurement and export.
 */
export function loadTemplateFont(id: TemplateFontId): Promise<LoadedTemplateFont> {
  const cached = loading.get(id)
  if (cached) return cached

  const task = (async () => {
    const font = TEMPLATE_FONTS.find((candidate) => candidate.id === id)
    if (!font) throw new Error(`Unknown family template font: ${id}`)
    const source = SOURCES[id]
    const cyrillic = CYRILLIC[id === 'libre-baskerville' ? 'lora' : id]
    const [regular, bold, license, basic, extended, fallbackLicense] = await Promise.all([
      source.regular(), source.bold(), source.license(), cyrillic.basic(), cyrillic.extended(),
      id === 'libre-baskerville' ? SOURCES.lora.license() : Promise.resolve(null)
    ])
    const [regularData, boldData, basicData, extendedData] = await Promise.all([
      fontDataUrl(regular.default), fontDataUrl(bold.default), fontDataUrl(basic.default), fontDataUrl(extended.default)
    ])
    const weights: { weight: string; data: string; unicodeRange?: string }[] = [
      { weight: '400', data: regularData },
      { weight: '700', data: boldData },
      // The unmodified Google Fonts variable files each support both weights.
      { weight: '400', data: extendedData, unicodeRange: CYRILLIC_EXT_RANGE },
      { weight: '700', data: extendedData, unicodeRange: CYRILLIC_EXT_RANGE },
      { weight: '400', data: basicData, unicodeRange: CYRILLIC_RANGE },
      { weight: '700', data: basicData, unicodeRange: CYRILLIC_RANGE }
    ]
    const faces = await Promise.all(weights.map(async ({ weight, data, unicodeRange }) => {
      const face = new FontFace(font.family, `url("${data}") format('woff2')`, {
        weight,
        style: 'normal',
        ...(unicodeRange ? { unicodeRange } : {})
      })
      return face.load()
    }))
    // Register the family atomically after every weight/subset has loaded.
    for (const face of faces) document.fonts.add(face)

    const rules = weights.map(({ weight, data, unicodeRange }) =>
      `@font-face{font-family:'${font.family}';font-style:normal;font-weight:${weight};src:url("${data}") format('woff2');${unicodeRange ? `unicode-range:${unicodeRange};` : ''}}`
    ).join('\n')
    const licenses = [license.default, fallbackLicense?.default].filter(Boolean).join('\n\n')
    return { family: font.family, css: `/*\n${licenses}\n*/\n${rules}` }
  })()

  loading.set(id, task)
  void task.catch(() => {
    if (loading.get(id) === task) loading.delete(id)
  })
  return task
}
