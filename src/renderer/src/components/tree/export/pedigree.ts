import type { PedigreeCouple, PedigreePerson } from '@shared/types'
import { COUPLE_H, COUPLE_W, layoutPedigree, type CoupleBox } from '@/lib/pedigreeLayout'
import { formatName } from '@/lib/utils'
import {
  AVATAR_CLIP_DEF,
  PRINT,
  avatarSvg,
  docBadge,
  esc,
  fitChars,
  truncate,
  type ExportContent,
  type Piece,
  type TreeSvg
} from './svgKit'

/** How thick the connectors are. */
const LINE = 2

export interface PedigreeLayoutOpts {
  colGap: number
  rowGap: number
  /** Ancestor generations to draw (root = 0). */
  ancGenerations: number
  /** Descendant generations to draw below the root (0 = none). */
  descGenerations: number
}

function span(p: PedigreePerson, content: ExportContent): string {
  if (content.hideLiving && p.living) return ''
  if (!content.dates) return ''
  if (p.birthYear && p.deathYear) return `${p.birthYear}–${p.deathYear}`
  if (p.birthYear) return `${p.birthYear}–${p.living ? content.livingLabel : content.deceasedLabel}`
  if (p.deathYear) return `–${p.deathYear}`
  return p.living ? content.livingLabel : content.deceasedLabel
}

function personName(p: PedigreePerson, content: ExportContent): string {
  if (content.hideLiving && p.living) return content.livingLabel
  return formatName(p.given, p.surname) || p.name
}

/** One person row of a couple card, drawn at local (0, y0). */
function personRow(p: PedigreePerson | null, y0: number, content: ExportContent): string {
  const cy = y0 + 21
  if (!p) {
    return (
      `<circle cx="26" cy="${cy}" r="16" fill="none" stroke="${PRINT.border}" ` +
      `stroke-dasharray="3 3"/>` +
      `<text x="50" y="${cy + 4}" font-size="13" fill="${PRINT.muted}">—</text>`
    )
  }
  const name = personName(p, content)
  const hasDocs = content.docs && p.docs > 0
  const nameW = COUPLE_W - 50 - 12 - (hasDocs ? 34 : 0)
  const out: string[] = []
  out.push(avatarSvg(26, cy, 16, name, p.sex, p.id, content))
  out.push(
    `<text x="50" y="${y0 + 18}" font-size="13" font-weight="600" fill="${PRINT.ink}">` +
      `${esc(truncate(name, fitChars(nameW, 13)))}</text>`
  )
  const s = span(p, content)
  if (s) {
    out.push(
      `<text x="50" y="${y0 + 34}" font-size="11" fill="${PRINT.muted}">${esc(s)}</text>`
    )
  }
  if (hasDocs) out.push(docBadge(p.docs, COUPLE_W - 12, y0 + 6))
  return out.join('')
}

/** A two-person couple card with marriage strip + optional children footer. */
function coupleCard(box: CoupleBox, isRoot: boolean, content: ExportContent): string {
  const { couple } = box
  const x = box.x
  const y = box.y - COUPLE_H / 2
  const out: string[] = []
  out.push(`<g transform="translate(${x},${y})">`)
  out.push(
    `<rect x="0" y="0" width="${COUPLE_W}" height="${COUPLE_H}" rx="12" fill="${PRINT.card}" ` +
      `stroke="${isRoot ? content.accent : PRINT.border}" stroke-width="${isRoot ? 2 : 1}"/>`
  )
  out.push(personRow(couple.primary, 0, content))

  // Marriage strip (two little rings + optional date/place).
  out.push(`<rect x="1" y="42" width="${COUPLE_W - 2}" height="18" fill="${PRINT.faint}"/>`)
  out.push(
    `<circle cx="13" cy="51" r="3.2" fill="none" stroke="${PRINT.muted}" stroke-width="1"/>` +
      `<circle cx="18" cy="51" r="3.2" fill="none" stroke="${PRINT.muted}" stroke-width="1"/>`
  )
  const mTxt = [content.dates ? couple.marriageDate : '', content.places ? couple.marriagePlace : '']
    .filter(Boolean)
    .join(' · ')
  if (mTxt) {
    out.push(
      `<text x="26" y="55" font-size="10" fill="${PRINT.muted}">` +
        `${esc(truncate(mTxt, fitChars(COUPLE_W - 36, 10)))}</text>`
    )
  }

  out.push(personRow(couple.partner, 60, content))

  if (couple.children.length > 0) {
    out.push(`<line x1="1" y1="102" x2="${COUPLE_W - 1}" y2="102" stroke="${PRINT.border}"/>`)
    out.push(
      `<text x="12" y="119" font-size="11" font-weight="600" fill="${PRINT.muted}">` +
        `${esc(content.childrenLabel)} (${couple.children.length})</text>`
    )
  }

  out.push(`</g>`)
  return out.join('')
}

/** The tree of the page with every branch open, as far as the given generations go. */
export function buildPedigreeTreeSvg(
  root: PedigreeCouple,
  opts: PedigreeLayoutOpts,
  content: ExportContent
): TreeSvg {
  const { boxes, links, width, height } = layoutPedigree(root, {
    colGap: opts.colGap,
    rowGap: opts.rowGap,
    margin: 40,
    opens: (_, side, generation) => generation < (side === 'anc' ? opts.ancGenerations : opts.descGenerations)
  })
  const pieces: Piece[] = []
  // Connectors first so cards paint on top within any shared tile.
  for (const l of links) {
    pieces.push({
      x: l.x0 - LINE,
      y: l.y0 - LINE,
      w: l.x1 - l.x0 + LINE * 2,
      h: l.y1 - l.y0 + LINE * 2,
      svg: `<path d="${l.d}" fill="none" stroke="${content.accent}" stroke-opacity="0.6" stroke-width="${LINE}"/>`
    })
  }
  for (const b of boxes) {
    pieces.push({
      x: b.x,
      y: b.y - COUPLE_H / 2,
      w: COUPLE_W,
      h: COUPLE_H,
      svg: coupleCard(b, b.couple.id === root.id, content)
    })
  }
  return { defs: AVATAR_CLIP_DEF, width, height, pieces }
}
