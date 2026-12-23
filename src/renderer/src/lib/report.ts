/** For text that goes into HTML. */
export const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** A result to be printed or kept: text on A4, in the colours of the program. The
 *  parts of `body` are HTML already. */
export function reportPage({ title, note, body }: { title: string; note: string; body: string }): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    @page { size: A4; margin: 16mm 15mm; }
    body { margin: 0; color: #1f1c18; font: 10.5pt/1.45 Inter, system-ui, 'Segoe UI', sans-serif; font-variant-numeric: tabular-nums; }
    h1 { margin: 0; font-size: 17pt; line-height: 1.25; }
    h2 { margin: 7mm 0 2mm; padding-bottom: 1.2mm; border-bottom: 1px solid #ddd8cf; font-size: 12pt; }
    h3 { margin: 4mm 0 1mm; font-size: 10.5pt; }
    p { margin: 1mm 0; }
    ol { margin: 0; padding-left: 7mm; }
    li { margin: .8mm 0; }
    section { break-inside: avoid; }
    small, .soft { color: #676056; font-size: 9.5pt; font-weight: 400; }
    .term { color: #0b7468; }
    table { width: 100%; border-collapse: collapse; }
    th { color: #676056; font-size: 9pt; font-weight: 600; text-align: left; }
    th, td { padding: 1.2mm 2mm 1.2mm 0; border-bottom: 1px solid #e8e4dc; vertical-align: top; }
    .n { text-align: right; white-space: nowrap; }
  </style></head><body><h1>${escapeHtml(title)}</h1><p class="soft">${escapeHtml(note)}</p>${body}</body></html>`
}
