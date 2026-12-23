/**
 * The look of the pages the program writes itself: the exported website and the
 * index. The colours are those of the interface (index.css), as values: a page has
 * to open anywhere, with nothing beside it.
 */
const LIGHT = {
  page: '#f7f4f0',
  card: '#ffffff',
  ink: '#1f1c18',
  soft: '#676056',
  line: '#ddd8cf',
  brand: '#15ac9c',
  link: '#0b7468',
  wash: '#d9f1ee',
  glow: 'radial-gradient(42vmax 42vmax at 0% 0%, #b8f0ea99, transparent 65%), radial-gradient(36vmax 36vmax at 100% 0%, #fbd9b066, transparent 62%), radial-gradient(40vmax 40vmax at 100% 100%, #dccbf466, transparent 60%)',
  shadow: '0 1px 2px #42362a0d, 0 14px 30px -24px #42362a80',
  men: '#0f766e',
  women: '#db2777',
  others: '#52525b'
}

const DARK: typeof LIGHT = {
  page: '#09090b',
  card: '#111114',
  ink: '#fafafa',
  soft: '#9d9da7',
  line: '#29292f',
  brand: '#1dd8c3',
  link: '#5eead4',
  wash: '#12302f',
  glow: 'radial-gradient(42vmax 42vmax at 0% 0%, #0e7f7655, transparent 65%), radial-gradient(40vmax 40vmax at 100% 0%, #5b21b640, transparent 62%), radial-gradient(38vmax 38vmax at 100% 100%, #0e4f8a40, transparent 60%)',
  shadow: 'none',
  men: '#5eead4',
  women: '#f9a8d4',
  others: '#d4d4d8'
}

const face = (color: string): string =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='${color}' stroke-width='2' stroke-linecap='round'><path d='M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2'/><circle cx='12' cy='7' r='4'/></svg>`
  )}")`

const vars = ({ men, women, others, ...colors }: typeof LIGHT): string =>
  Object.entries({ ...colors, men: face(men), women: face(women), others: face(others) })
    .map(([name, value]) => `--${name}: ${value};`)
    .join(' ')

const BASE = `
:root { color-scheme: light dark; ${vars(LIGHT)} }
@media (prefers-color-scheme: dark) { :root { ${vars(DARK)} } }
@media print { :root { color-scheme: light; ${vars(LIGHT)} --page: #fff; --glow: none; --shadow: none; } }
@page { margin: 14mm; }
* { box-sizing: border-box; }
body { margin: 0; color: var(--ink); background: var(--glow) fixed var(--page); font: 400 1rem/1.5 Inter, system-ui, -apple-system, 'Segoe UI', Roboto, 'Segoe UI Symbol', 'Apple Symbols', 'DejaVu Sans', sans-serif; font-variant-numeric: tabular-nums; }
h1, h2, h3 { margin: 0; font-weight: 600; line-height: 1.25; }
h1 { font-size: 1.375rem; }
h2 { font-size: 1.0625rem; }
h3 { font-size: 1rem; }
p, ul, dl, dd { margin: 0; padding: 0; }
ul { list-style: none; }
small { font-size: inherit; font-weight: 400; color: var(--soft); }
a { color: inherit; text-decoration: none; }
a:hover { color: var(--link); }
:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
[hidden] { display: none !important; }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 16px; box-shadow: var(--shadow); }
.who::before { content: ''; display: inline-block; flex: none; width: 1.75rem; height: 1.75rem; border-radius: 50%; background: var(--others) center / 58% no-repeat #71717a33; vertical-align: middle; }
.who.m::before { background: var(--men) center / 58% no-repeat #14b8a633; }
.who.f::before { background: var(--women) center / 58% no-repeat #ec489933; }
.logo { flex: none; width: 2.25rem; height: 2.25rem; }
`

/** The program's mark, as in the corner of its window. */
export const LOGO = `<svg class="logo" viewBox="16 16 480 480" aria-hidden="true"><defs><linearGradient id="tm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#16c2ad"/><stop offset="1" stop-color="#0d7a6e"/></linearGradient></defs><rect x="16" y="16" width="480" height="480" rx="116" fill="url(#tm)"/><path d="M256 424V300" stroke="#fff" stroke-width="26" stroke-linecap="round"/><path d="M256 320C287.5 252.3 219 188.5 182.4 169 175.2 209.9 183.2 303.1 256 320ZM256 320C328.8 303.1 336.8 209.9 329.6 169 293 188.5 224.5 252.3 256 320Z" fill="#fff"/></svg>`

export const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** A page in one file: nothing is loaded from anywhere. */
export function pageHtml(page: {
  lang: string
  title: string
  css?: string
  body: string
  script?: string
}): string {
  return `<!doctype html>
<html lang="${page.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(page.title)}</title>
<style>
${BASE}${page.css ?? ''}</style>
</head>
<body>
${page.body}
${page.script ? `<script>\n${page.script}\n</script>\n` : ''}</body>
</html>
`
}
