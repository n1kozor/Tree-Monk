/** The narrowest physical width a plotter export accepts. */
export const MIN_PAGE_WIDTH_MM = 100
/** A single PDF page can be at most this large on either side. */
export const MAX_PDF_PAGE_MM = 4800

/** Why a physical export size is refused — null when it is fine. SVG has NO
 *  upper limit: it is a scalable vector file, so even the tree's natural size
 *  (often well beyond 100 m on big trees) must stay exportable. */
export type PlotterSizeProblem = 'invalid' | 'tooNarrow' | 'pdfTooLarge'

export function plotterSizeProblem(
  width: number,
  height: number,
  pageWidthMm: number,
  format: 'pdf' | 'svg'
): PlotterSizeProblem | null {
  if (![width, height, pageWidthMm].every(Number.isFinite) || width <= 0 || height <= 0) return 'invalid'
  if (pageWidthMm < MIN_PAGE_WIDTH_MM) return 'tooNarrow'
  const pageHeightMm = (pageWidthMm * height) / width
  if (format === 'pdf' && Math.max(pageWidthMm, pageHeightMm) > MAX_PDF_PAGE_MM) return 'pdfTooLarge'
  return null
}

export function plotterSize(width: number, height: number, pageWidthMm: number, format: 'pdf' | 'svg'): { width: number; height: number } {
  const problem = plotterSizeProblem(width, height, pageWidthMm, format)
  if (problem === 'pdfTooLarge') throw new Error(`PDF page exceeds ${MAX_PDF_PAGE_MM} mm; choose SVG or tiled PDF`)
  if (problem) throw new Error('Invalid plotter dimensions')
  return { width: pageWidthMm, height: (pageWidthMm * height) / width }
}
