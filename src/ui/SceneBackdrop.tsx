import { isSceneTheme, useTheme, type ThemeId } from './theme'

/**
 * The painted background of the scene themes: light glows, stars and a silhouette at the bottom.
 * The land is drawn in a 1440×250 box that keeps its proportions and is cropped at the sides, so
 * the centrepiece (x ≈ 800) stays on screen on a phone.
 */
export function SceneBackdrop() {
  const theme = useTheme()
  if (!isSceneTheme(theme)) return null
  return (
    <div aria-hidden="true" className="scene">
      <div className="scene-stars" />
      <div className="scene-stars twinkle" />
      {theme === 'night' && <div className="scene-moon" />}
      {theme === 'aurora' && (
        <>
          {/* Blur on the wrapper, clip on the inner band: the edges stay soft. */}
          <div className="scene-ribbon one">
            <i />
          </div>
          <div className="scene-ribbon two">
            <i />
          </div>
        </>
      )}
      <svg className="scene-land" viewBox="0 0 1440 250" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="scene-near" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: 'var(--ridge-near-top)' }} />
            <stop offset="1" style={{ stopColor: 'var(--ridge-near-bottom)' }} />
          </linearGradient>
          <radialGradient id="scene-sun">
            <stop offset="0" stopColor="#ffe6bd" />
            <stop offset="0.65" stopColor="#ffbf85" />
            <stop offset="1" stopColor="#f2874c" />
          </radialGradient>
          <radialGradient id="scene-sun-halo">
            <stop offset="0.55" stopColor="#ff9a5c" stopOpacity="0.28" />
            <stop offset="1" stopColor="#ff9a5c" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="scene-beam" x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="#fff3c4" stopOpacity="0.32" />
            <stop offset="1" stopColor="#fff3c4" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="scene-window">
            <stop offset="0" style={{ stopColor: 'var(--window-light)', stopOpacity: 0.55 }} />
            <stop offset="1" style={{ stopColor: 'var(--window-light)', stopOpacity: 0 }} />
          </radialGradient>
        </defs>
        <Land theme={theme} />
      </svg>
    </div>
  )
}

const FAR_RIDGE =
  'M0 160 L150 112 L280 146 L430 92 L560 136 L700 104 L800 70 L900 118 L1040 92 L1180 146 L1320 100 L1440 128 V250 H0Z'
const NEAR_POINTS: [number, number][] = [
  [0, 200],
  [200, 160],
  [380, 196],
  [560, 150],
  [760, 194],
  [960, 158],
  [1160, 204],
  [1320, 166],
  [1440, 188],
]
const NEAR_RIDGE = `M${NEAR_POINTS.map(([x, y]) => `${x} ${y}`).join(' L')} V250 H0Z`

function nearY(x: number): number {
  for (let i = 1; i < NEAR_POINTS.length; i++) {
    const [x0, y0] = NEAR_POINTS[i - 1]!
    const [x1, y1] = NEAR_POINTS[i]!
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
  }
  return NEAR_POINTS[NEAR_POINTS.length - 1]![1]
}

/** A rook-shaped keep, 34 wide and 46 tall, standing on (x, y); its window is lit. */
function Castle({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x - 17 * 1.35} ${y - 46 * 1.35}) scale(1.35)`}>
      <circle cx="17" cy="28" r="16" fill="url(#scene-window)" />
      <path
        d="M0 46 L34 46 L34 40 L30 40 L28 18 L32 18 L32 6 L27 6 L27 11 L22 11 L22 6 L12 6 L12 11 L7 11 L7 6 L2 6 L2 18 L6 18 L4 40 L0 40 Z"
        style={{ fill: 'var(--ridge-far)' }}
      />
      <rect x="14.5" y="23" width="5" height="8" rx="2.5" style={{ fill: 'var(--window-light)' }} />
    </g>
  )
}

/** Spruce trees along the near ridge, with a fixed rhythm (no randomness between renders). */
function Spruces() {
  const trees: string[] = []
  for (let x = 14; x < 1440; x += 23 + ((x * 7) % 19)) {
    const h = 16 + ((x * 13) % 17)
    const y = nearY(x) + 3
    const w = h * 0.36
    trees.push(
      `M${x - w} ${y} L${x - w * 0.4} ${y - h * 0.42} L${x - w * 0.7} ${y - h * 0.42} L${x} ${y - h} L${x + w * 0.7} ${y - h * 0.42} L${x + w * 0.4} ${y - h * 0.42} L${x + w} ${y} Z`,
    )
  }
  return <path d={trees.join(' ')} fill="url(#scene-near)" />
}

function wave(y: number, amp: number, len: number): string {
  let d = `M0 ${y} Q${len / 2} ${y - amp} ${len} ${y}`
  for (let x = 2 * len; x <= 1440 + len; x += len) d += ` T${x} ${y}`
  return `${d} V250 H0Z`
}

function Land({ theme }: { theme: ThemeId }) {
  switch (theme) {
    case 'night':
      return (
        <>
          <path d={FAR_RIDGE} style={{ fill: 'var(--ridge-far)' }} opacity="0.8" />
          <Castle x={800} y={72} />
          <path d={NEAR_RIDGE} fill="url(#scene-near)" />
        </>
      )
    case 'sunset':
      return (
        <>
          <circle cx="800" cy="136" r="125" fill="url(#scene-sun-halo)" />
          <circle cx="800" cy="136" r="78" fill="url(#scene-sun)" />
          <path
            d="M0 170 L160 140 L320 168 L480 130 L640 160 L760 150 Q800 142 840 150 L980 168 L1120 134 L1280 164 L1440 140 V250 H0Z"
            style={{ fill: 'var(--ridge-far)' }}
          />
          <Castle x={800} y={148} />
          <path d={NEAR_RIDGE} fill="url(#scene-near)" />
        </>
      )
    case 'aurora':
      return (
        <>
          <path d={FAR_RIDGE} style={{ fill: 'var(--ridge-far)' }} opacity="0.85" />
          <Spruces />
          <path d={NEAR_RIDGE} fill="url(#scene-near)" />
        </>
      )
    case 'ocean':
      return (
        <>
          <path d="M800 85 L120 40 L120 140 Z" fill="url(#scene-beam)" />
          <path d={wave(170, 10, 120)} fill="#0b2147" opacity="0.7" />
          <path
            d="M690 250 L716 200 Q760 178 800 182 Q852 178 884 204 L910 250 Z"
            style={{ fill: 'var(--ridge-near-top)' }}
          />
          {/* Lighthouse shaped like a rook: tapered tower, lamp room, crenellated top. */}
          <path
            d="M782 186 L786 98 L814 98 L818 186 Z M780 98 L820 98 L820 92 L780 92 Z M776 66 L824 66 L824 78 L776 78 Z M776 66 L776 56 L784 56 L784 61 L792 61 L792 56 L808 56 L808 61 L816 61 L816 56 L824 56 L824 66 Z"
            style={{ fill: 'var(--ridge-near-top)' }}
          />
          <circle cx="800" cy="85" r="20" fill="url(#scene-window)" />
          <rect
            x="787"
            y="78"
            width="26"
            height="14"
            rx="2"
            style={{ fill: 'var(--window-light)' }}
          />
          <path d={wave(200, 8, 90)} fill="#0a1a3a" />
          <path d={wave(226, 6, 70)} fill="#020617" />
        </>
      )
    default:
      return null
  }
}
