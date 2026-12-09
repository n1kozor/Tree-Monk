export function plotterSize(width: number, height: number, pageWidthMm: number, format: 'pdf' | 'svg'): { width: number; height: number } {
  if (![width, height, pageWidthMm].every(Number.isFinite) || width <= 0 || height <= 0 || pageWidthMm < 100 || pageWidthMm > 100000) throw new Error('Invalid plotter dimensions')
  const pageHeightMm = pageWidthMm * height / width
  if (format === 'pdf' && Math.max(pageWidthMm, pageHeightMm) > 4800) throw new Error('PDF page exceeds 4800 mm; choose SVG or tiled PDF')
  return { width: pageWidthMm, height: pageHeightMm }
}
