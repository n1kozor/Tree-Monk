import { useEffect, useState, type CSSProperties } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { BRAND, BRAND_GRADIENT } from '@/lib/brand'
import { cn } from '@/lib/utils'
import { PRODUCT_BRAND, PRODUCT_EDITION } from '@shared/product'
import { FsSolutionBadge } from '@/components/common/FsBrand'
import { useSettings } from '@/store/useSettings'
import './preloader.css'

/**
 * The launch splash: one tree, grown from a seed, roots to canopy.
 *
 * A seed settles on a hairline of soil. Roots reach down while the trunk
 * rises; the trunk forks, and forks again, 1 → 2 → 4 → 8 → 16, the way a
 * pedigree doubles with every generation back; and leaves open just behind
 * each growing tip. Once the crown is full it sways, slowly, around the foot of
 * the trunk. The wordmark rises underneath, then the edition and the tagline.
 *
 * The growth is done by ~3 s. App.tsx keeps the splash up for at least 5.5 s
 * (and drops it after 20 s at the latest), so the grown tree stands for a
 * moment before the splash fades out.
 *
 * Everything is SVG + CSS animation (preloader.css). The wood is drawn once,
 * finished and tapering; what grows is a mask of plain strokes that uncovers it.
 * The geometry below is computed once, when the module loads, from a few small
 * tables.
 */

type Pt = readonly [number, number]
type Cubic = readonly [Pt, Pt, Pt, Pt]

/** The foot of the trunk, on the soil line: everything grows from here. */
const FOOT: Pt = [100, 150]
/** The emblem's viewBox: crown, soil and roots, with a little air. */
const VIEW = { x: 0, y: 12, w: 200, h: 184 } as const
/** Half the width of the soil hairline. */
const SOIL_HALF = 58

const toRad = (deg: number): number => (deg * Math.PI) / 180
/** Unit vector for a compass angle: 0° up, 90° right, 180° down. */
const heading = (deg: number): Pt => [Math.sin(toRad(deg)), -Math.cos(toRad(deg))]
const unit = (x: number, y: number): Pt => {
  const l = Math.hypot(x, y) || 1
  return [x / l, y / l]
}
const r1 = (v: number): number => Math.round(v * 10) / 10
const r2 = (v: number): number => Math.round(v * 100) / 100

/** Deterministic noise in [-0.5, 0.5): irregular, yet the same tree every launch. */
function noise(i: number, k: number): number {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
  return v - Math.floor(v) - 0.5
}

/** The draw easing (--tm-ease-grow in preloader.css). */
const GROW_EASE = [0.37, 0, 0.18, 1] as const

/** The share of a draw's duration after which its tip has covered `p` of the
 *  path, under GROW_EASE: a leaf opens just as the growing tip passes it. */
function timeToReach(p: number): number {
  const [x1, y1, x2, y2] = GROW_EASE
  const at = (a: number, b: number, s: number): number =>
    3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s
  let lo = 0
  let hi = 1
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (at(y1, y2, mid) < p) lo = mid
    else hi = mid
  }
  return at(x1, x2, (lo + hi) / 2)
}

/** A point on a cubic, and the compass angle of the curve there. */
function pointOn(c: Cubic, t: number): { x: number; y: number; angle: number } {
  const u = 1 - t
  const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
  const dw = [-3 * u * u, 3 * u * u - 6 * u * t, 6 * u * t - 3 * t * t, 3 * t * t]
  let x = 0
  let y = 0
  let dx = 0
  let dy = 0
  for (let k = 0; k < 4; k++) {
    x += w[k] * c[k][0]
    y += w[k] * c[k][1]
    dx += dw[k] * c[k][0]
    dy += dw[k] * c[k][1]
  }
  return { x, y, angle: (Math.atan2(dx, -dy) * 180) / Math.PI }
}

/** One limb of the tree, uncovered over [delay, delay + dur] seconds. */
interface Limb {
  curve: Cubic
  /** The curve as an SVG path. */
  d: string
  /** How thick it is where it starts and at its tip… */
  from: number
  to: number
  /** …and how much thicker still at its very foot (the trunk). */
  flare: number
  delay: number
  dur: number
  gen: number
  /** Which side of its parent it leaves on (-1 left, 1 right): leaves alternate by it. */
  side: number
}

/** A cubic from s to e, leaving along t0 and arriving along t1 (unit vectors). */
function limb(s: Pt, e: Pt, t0: Pt, t1: Pt, rest: Omit<Limb, 'd' | 'curve'>): Limb {
  const k = Math.hypot(e[0] - s[0], e[1] - s[1]) * 0.38
  const c1: Pt = [s[0] + t0[0] * k, s[1] + t0[1] * k]
  const c2: Pt = [e[0] - t1[0] * k, e[1] - t1[1] * k]
  return {
    ...rest,
    delay: r2(rest.delay),
    d: `M${r1(s[0])} ${r1(s[1])}C${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} ${r1(e[0])} ${r1(e[1])}`,
    curve: [s, c1, c2, e]
  }
}

/** The limb as wood: an outline that narrows toward its rounded tip. */
function outline({ curve, from, to, flare }: Limb): string {
  const STEPS = 10
  const left: string[] = []
  const right: string[] = []
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS
    const { x, y, angle } = pointOn(curve, t)
    const half = (from + (to - from) * t + flare * (1 - t) ** 4) / 2
    const [nx, ny] = heading(angle + 90)
    left.push(`${r2(x - nx * half)} ${r2(y - ny * half)}`)
    right.unshift(`${r2(x + nx * half)} ${r2(y + ny * half)}`)
  }
  return `M${left.join('L')}A${to / 2} ${to / 2} 0 0 1 ${right.join('L')}Z`
}

/**
 * The crown is laid out like a fan chart. The trunk forks four times — 1, 2,
 * 4, 8, 16, the way a pedigree doubles with every generation back — and each
 * generation ends on its own arc around the fork, every limb in the middle of
 * the angle its descendants fan over. The sixteen twigs close the dome.
 */
const FORK: Pt = [100, 115]
/** The angle the outermost twigs fan over, left to right. */
const FAN = 156
/** Per generation: distance of the limb ends from the fork, thickness at the start and at the
 *  tip (never thicker than the tip it springs from), draw time. */
const RADII = [0, 24, 44, 61, 75]
const GIRTHS = [
  { from: 5.8, to: 4.4 },
  { from: 4, to: 2.9 },
  { from: 2.8, to: 1.9 },
  { from: 1.8, to: 1.2 },
  { from: 1.15, to: 0.6 }
]
const DURS = [0.66, 0.5, 0.46, 0.42, 0.38]
/** How far a limb may stray from its place in the fan (share of its angle):
 *  the main limbs keep the crown balanced, the twigs are free to wander. */
const WANDER = [0, 0.06, 0.12, 0.2, 0.26]
const GENERATIONS = 4

function growCrown(): Limb[] {
  const out: Limb[] = []
  const up = heading(0)
  // The trunk leans a hair to the left at both ends: a soft S, not a post.
  const trunk = limb(FOOT, FORK, heading(-4), heading(-4), {
    ...GIRTHS[0],
    flare: 4.2,
    delay: 0.38,
    dur: DURS[0],
    gen: 0,
    side: 0
  })
  out.push(trunk)

  const fork = (parent: Limb, parentAngle: number, inDir: Pt, gen: number, n: number): void => {
    const span = FAN / 2 ** gen
    for (const side of [-1, 1]) {
      const id = gen * 97 + n * 2 + (side > 0 ? 1 : 0)
      const angle = parentAngle + (side * span) / 2 + noise(id, 7) * span * WANDER[gen]
      const radius = RADII[gen] * (1 + noise(id, 8) * WANDER[gen] * 0.4)
      const radial = heading(angle)
      // A touch wider than tall at the sides, a touch taller at the crown.
      const end: Pt = [FORK[0] + radial[0] * radius * 0.98, FORK[1] + radial[1] * radius * 1.05]
      const start = parent.curve[3]
      const chord = unit(end[0] - start[0], end[1] - start[1])
      // Leave in the parent's direction, arrive pointing outward from the fork.
      const t0 = unit(inDir[0] * 0.55 + chord[0] * 0.45, inDir[1] * 0.55 + chord[1] * 0.45)
      const t1 = unit(chord[0] * 0.5 + radial[0] * 0.5, chord[1] * 0.5 + radial[1] * 0.5)
      // Start once the parent's tip nears the fork (78 % of its draw ≈ 97 % of
      // its length): the growth flows on without a gap. A little noise keeps
      // the limbs from marching in step.
      const delay = parent.delay + parent.dur * 0.78 + (noise(id, 9) + 0.5) * 0.06
      const child = limb(start, end, t0, t1, { ...GIRTHS[gen], flare: 0, delay, dur: DURS[gen], gen, side })
      out.push(child)
      if (gen < GENERATIONS) fork(child, angle, t1, gen + 1, n * 2 + (side > 0 ? 1 : 0))
    }
  }
  fork(trunk, 0, up, 1, 0)
  return out
}

/**
 * [parent row (-1 = the foot), chord°, length, start tilt°, end tilt°, thickness at the start, at the tip]
 *
 * The chord is the straight line from a root's start to its end; the tilts
 * turn its tangents off that line at either end. 180° is straight down.
 */
type RootRow = readonly [number, number, number, number, number, number, number]

/** Two deep roots that fork, two shallow ones, and a tap root. */
const ROOT_ROWS: readonly RootRow[] = [
  [-1, 212, 29, -12, 10, 3.2, 1.4],
  [-1, 148, 29, 12, -10, 3.2, 1.4],
  [-1, 252, 30, -6, 10, 2.6, 0.5],
  [-1, 108, 30, 6, -10, 2.6, 0.5],
  [-1, 181, 33, -3, 3, 2.4, 0.5],
  [0, 236, 17, -6, 8, 1.3, 0.45],
  [0, 196, 17, -4, 4, 1.2, 0.45],
  [1, 124, 17, 6, -8, 1.3, 0.45],
  [1, 164, 17, 4, -4, 1.2, 0.45]
]

function growRoots(): Limb[] {
  const out: Limb[] = []
  ROOT_ROWS.forEach(([parentRow, chord, len, tilt0, tilt1, from, to], row) => {
    const parent = parentRow < 0 ? undefined : out[parentRow]
    const s = parent ? parent.curve[3] : FOOT
    const c = heading(chord)
    const end: Pt = [s[0] + c[0] * len, s[1] + c[1] * len]
    const delay = parent ? parent.delay + parent.dur * 0.78 : 0.3 + (noise(row, 2) + 0.5) * 0.1
    out.push(
      limb(s, end, heading(chord + tilt0), heading(chord + tilt1), {
        from,
        to,
        flare: 0,
        delay,
        dur: parent ? 0.5 : 0.7,
        gen: parent ? 1 : 0,
        side: 0
      })
    )
  })
  return out
}

const CROWN = growCrown()
const ROOTS = growRoots()

/** One leaf, 10 units long, its stalk at (0, 0), pointing up; and its midrib. */
const LEAF_PATH = 'M0 0C2.6-1.6 3.4-5.6 0-10C-3.3-5.9-2.5-1.8 0 0Z'
const VEIN_PATH = 'M0-.9Q.5-4.6.2-7.4'

/** Leaves along a limb, by generation: [where along it, side, angle off it°, size].
 *  Side 1 is the limb's outer side (the side it forked off to), -1 the inner
 *  one, 0 its tip. The trunk and the two main limbs stay bare. */
const LEAF_PLAN: Record<number, readonly (readonly [number, number, number, number])[]> = {
  2: [[0.7, 1, 48, 1.2]],
  3: [
    [0.55, 1, 50, 1.15],
    [0.85, -1, 44, 1.2]
  ],
  4: [
    [0.45, -1, 50, 1.1],
    [0.75, 1, 44, 1.2],
    [1, 0, 0, 1.35]
  ]
}

interface Leaf {
  x: number
  y: number
  angle: number
  size: number
  tone: number
  delay: number
  /** The angle the leaf opens from, relative to where it settles. */
  twist: number
}

function sprout(limbs: readonly Limb[]): Leaf[] {
  const leaves: Leaf[] = []
  for (const branch of limbs) {
    const plan = LEAF_PLAN[branch.gen]
    if (!plan) continue
    for (const [t, side, spread, size] of plan) {
      const n = leaves.length
      const at = pointOn(branch.curve, t)
      const turn = branch.side * side
      // Light from above: the top of the crown palest, its underside darkest.
      let tone = at.y < 52 ? 1 : at.y < 80 ? 2 : 3
      const shade = noise(n, 4)
      if (shade > 0.3) tone = Math.min(3, tone + 1)
      else if (shade < -0.36) tone = Math.max(1, tone - 1)
      leaves.push({
        x: r1(at.x),
        y: r1(at.y),
        angle: r1(at.angle + turn * spread + noise(n, 3) * 14),
        size: r2(size * (1 + noise(n, 5) * 0.14)),
        tone,
        // The tip leaf opens a touch before its twig is quite finished.
        delay: r2(branch.delay + branch.dur * timeToReach(Math.min(t, 0.96)) + 0.03),
        twist: turn === 0 ? (noise(n, 6) > 0 ? 16 : -16) : -turn * 22
      })
    }
  }
  // Darker leaves first, so the pale ones lie on top: depth without shading.
  return leaves.sort((a, b) => b.tone - a.tone)
}

const LEAVES = sprout(CROWN)

const VIEWBOX = `${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`
/** The sway pivots on the foot of the trunk. */
const PIVOT = `${r1(((FOOT[0] - VIEW.x) / VIEW.w) * 100)}% ${r1(((FOOT[1] - VIEW.y) / VIEW.h) * 100)}%`

const drawn = (delay: number, dur: number): CSSProperties => ({
  animationDelay: `${delay}s`,
  animationDuration: `${dur}s`
})

/** "TreeMonk" → "Tree" + "Monk": the wordmark's two tones split at the inner capital. */
const BRAND_SPLIT = /^(.+?)([A-Z].*)$/.exec(PRODUCT_BRAND)
/** "2027 Essentials" → the year joins the wordmark ("TreeMonk 2027"), the
 *  edition sits under it. An edition of any other shape is shown whole. */
const EDITION_SPLIT = /^(\d{4})\s+(.+)$/.exec(PRODUCT_EDITION)
const YEAR = EDITION_SPLIT ? EDITION_SPLIT[1] : null
const EDITION = EDITION_SPLIT ? EDITION_SPLIT[2] : PRODUCT_EDITION

/** The wood of all these limbs in one shape, uncovered limb by limb. One shape, so that where
 *  limbs meet nothing overlaps into a darker knot. */
function Wood({ id, limbs }: { id: string; limbs: readonly Limb[] }): JSX.Element {
  const strokes = limbs.flatMap((l) => {
    // Hardly wider than the wood, so that the growing tip is round.
    const tip = { ...l, width: l.from + 0.5 }
    // Where a foot flares, a wide stroke follows: the trunk thickens behind its tip.
    return l.flare ? [tip, { ...l, width: l.from + l.flare + 1, delay: l.delay + 0.15 }] : [tip]
  })
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x={VIEW.x} y={VIEW.y} width={VIEW.w} height={VIEW.h}>
        {strokes.map((l, i) => (
          <path key={i} className="tm-draw tm-uncover" d={l.d} pathLength={1} strokeWidth={r1(l.width)} style={drawn(r2(l.delay), l.dur)} />
        ))}
      </mask>
      <path className="tm-wood" d={limbs.map(outline).join('')} mask={`url(#${id})`} />
    </>
  )
}

function Emblem(): JSX.Element {
  return (
    <div className="tm-emblem" style={{ aspectRatio: `${VIEW.w} / ${VIEW.h}` }} aria-hidden="true">
      {/* Still layer: soil, seed and roots. */}
      <svg className="tm-layer" viewBox={VIEWBOX}>
        <defs>
          <linearGradient
            id="tm-soil-fade"
            className="tm-soil-grad"
            gradientUnits="userSpaceOnUse"
            x1={FOOT[0] - SOIL_HALF}
            y1={0}
            x2={FOOT[0] + SOIL_HALF}
            y2={0}
          >
            <stop offset="0" stopColor="currentColor" stopOpacity="0" />
            <stop offset="0.32" stopColor="currentColor" />
            <stop offset="0.68" stopColor="currentColor" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[-1, 1].map((side) => (
          <path
            key={side}
            className="tm-draw tm-soil"
            d={`M${FOOT[0]} ${FOOT[1]}H${FOOT[0] + side * SOIL_HALF}`}
            pathLength={1}
            style={drawn(0.16, 0.9)}
          />
        ))}
        <g className="tm-roots">
          <circle className="tm-seed" cx={FOOT[0]} cy={FOOT[1]} r={2.2} />
          <Wood id="tm-roots-grown" limbs={ROOTS} />
        </g>
      </svg>

      {/* Swaying layer: trunk, limbs and leaves. */}
      <div className="tm-layer tm-sway" style={{ transformOrigin: PIVOT }}>
        <svg className="tm-layer" viewBox={VIEWBOX}>
          <Wood id="tm-crown-grown" limbs={CROWN} />
          {LEAVES.map((leaf, i) => (
            <g key={i} transform={`translate(${leaf.x} ${leaf.y}) rotate(${leaf.angle}) scale(${leaf.size})`}>
              <g
                className="tm-leaf"
                style={{ animationDelay: `${leaf.delay}s`, '--tm-twist': `${leaf.twist}deg` } as CSSProperties}
              >
                <path className={`tm-tone-${leaf.tone}`} d={LEAF_PATH} />
                <path className="tm-vein" d={VEIN_PATH} />
              </g>
            </g>
          ))}
        </svg>
      </div>
    </div>
  )
}

export function Preloader(): JSX.Element {
  // The FamilySearch Solutions logo appears only when an AppKey is actually
  // present — a build without the integration must never show its branding.
  const [fsOn, setFsOn] = useState(false)
  useEffect(() => {
    let alive = true
    void window.api.familysearch
      .configured()
      .then((ok) => {
        if (alive) setFsOn(ok)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  const { t } = useTranslation()

  // Motion off — the OS "reduce motion" setting or the app's own Animations
  // toggle — shows the grown tree at once. (MotionConfig in App.tsx follows the
  // app toggle only, so the OS setting is checked here as well.)
  const osReduce = useReducedMotion()
  const animations = useSettings((s) => s.animations)
  const still = osReduce === true || !animations

  const brandVars = {
    '--tm-teal': BRAND.teal,
    '--tm-teal-light': BRAND.tealLight,
    '--tm-deep': BRAND.deep,
    '--tm-brand-ink': BRAND.ink
  } as CSSProperties

  return (
    <motion.div
      className="fixed inset-0 z-[200]"
      initial={{ opacity: 1 }}
      exit={still ? { opacity: 0 } : { opacity: 0, y: -10 }}
      transition={{ duration: 0.7, ease: [0.4, 0, 0.2, 1] }}
    >
      <div
        className={cn('tm-splash absolute inset-0 flex flex-col items-center justify-center overflow-hidden', still && 'tm-still')}
        style={brandVars}
      >
        <div className="relative flex flex-col items-center">
          <Emblem />

          {/* Wordmark: rises from behind its own edge. The year joins it. */}
          <div className="tm-mark-clip mt-4">
            <div className="tm-mark" style={{ animationDelay: '1.45s' }}>
              {BRAND_SPLIT ? (
                <>
                  <span className="tm-mark-tree" style={{ backgroundImage: BRAND_GRADIENT }}>
                    {BRAND_SPLIT[1]}
                  </span>
                  <span>{BRAND_SPLIT[2]}</span>
                </>
              ) : (
                <span>{PRODUCT_BRAND}</span>
              )}
              {YEAR && (
                <span className="tm-year" style={{ animationDelay: '1.85s' }}>
                  {YEAR}
                </span>
              )}
            </div>
          </div>

          {/* Edition: quieter, under the wordmark, so the two builds are told
              apart at a glance. */}
          <div className="tm-edition" style={{ animationDelay: '2.1s' }}>
            {EDITION}
          </div>

          <p className="tm-tagline" style={{ animationDelay: '2.35s' }}>
            {t('preloader.tagline')}
          </p>

          {/* The official FamilySearch Solutions Program logo. The artwork carries
              its own wording, so no label is added; it sits below and smaller than
              the TreeMonk wordmark, which stays dominant. Shown only when the build
              actually has an AppKey — a keyless build must not display FS branding. */}
          {fsOn && (
            <div className="tm-badge" style={{ animationDelay: '2.6s' }}>
              <FsSolutionBadge height={52} />
            </div>
          )}
        </div>
      </div>
    </motion.div>
  )
}
