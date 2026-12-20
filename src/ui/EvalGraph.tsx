import { memo, useMemo, type PointerEvent } from 'react'
import type { MoveAnalysis, MoveClass, Phase } from '../core/analysis/types'
import { t } from '../i18n'
import {
  computeBranchDiamonds,
  computePhaseBands,
  EVAL_GRAPH_HEIGHT as H,
  EVAL_GRAPH_PAD as PAD,
  EVAL_GRAPH_WIDTH as W,
  evalGraphX,
  evalGraphY,
} from './evalGraphGeometry'

// White's share of the winning chances is drawn light on the dark surface (#0f172a).
const AREA = '#cbd5e1'
const LINE = '#e2e8f0'
const GRID = '#334155'
const CURRENT = '#10b981'
const SURFACE = '#0f172a'
const BRANCH_FILL = '#38bdf8'
const BRANCH_STROKE = '#0f172a'
// The move-class colours used in the move list, so a dot and its "??" match.
const MARKERS: Partial<Record<MoveClass, string>> = {
  inaccuracy: '#fde047',
  mistake: '#fb923c',
  blunder: '#fb7185',
}
const PHASE_BAND_FILL: Record<Phase, string> = {
  opening: '#38bdf8',
  middlegame: '#a855f7',
  endgame: '#10b981',
}

/**
 * White's winning chances through the game (0 at the bottom, 100 at the top). Inaccuracies,
 * mistakes and blunders are dots; What-If variation anchors are sky-blue diamonds; subtle
 * background bands mark Opening / Middlegame / Endgame. Tapping or dragging jumps to that move.
 * Memoized so stepping through plies only updates the cursor line without rebuilding SVG paths.
 */
export const EvalGraph = memo(function EvalGraph({
  wins,
  moves,
  ply,
  onSelect,
  branchPlies,
  branchCounts,
}: {
  /** White's win% for each position: index 0 is the start, index i is after ply i. */
  wins: readonly number[]
  moves: readonly MoveAnalysis[]
  ply: number
  onSelect: (ply: number) => void
  /** Optional set/list of main-game plies where the user has created What-If variation branches. */
  branchPlies?: ReadonlySet<number> | readonly number[]
  /** Optional count of sibling branches per anchor ply for diamond marker tooltips. */
  branchCounts?: Readonly<Record<number, number>>
}) {
  const last = Math.max(1, wins.length - 1)

  const geometry = useMemo(() => {
    const px = (i: number) => evalGraphX(i, last)
    const py = (win: number) => evalGraphY(win)
    const line = wins.map((w, i) => `${i ? 'L' : 'M'}${px(i)},${py(w)}`).join('')
    const area = `${line}L${px(wins.length - 1)},${H - PAD}L${px(0)},${H - PAD}Z`
    const phaseBands = computePhaseBands(moves, last)
    const dots = moves.flatMap((move) => {
      const color = MARKERS[move.moveClass]
      const win = wins[move.ply]
      if (!color || win === undefined) return []
      return [
        {
          ply: move.ply,
          cx: px(move.ply),
          cy: py(win),
          color,
          title: `${Math.ceil(move.ply / 2)}${move.color === 'white' ? '.' : '…'} ${move.san}`,
        },
      ]
    })
    return { line, area, phaseBands, dots }
  }, [last, moves, wins])

  const diamonds = useMemo(
    () => computeBranchDiamonds(wins, branchPlies, branchCounts),
    [wins, branchPlies, branchCounts],
  )

  function select(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const ratio = (event.clientX - box.left) / box.width
    onSelect(Math.max(0, Math.min(last, Math.round(((ratio * W - PAD) / (W - 2 * PAD)) * last))))
  }

  const cursorX = evalGraphX(ply, last)

  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="flex justify-between text-xs text-slate-400">
        <span>{t('viewer.review.graph')}</span>
        <span className="hidden sm:inline">{t('viewer.review.graphHint')}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full cursor-pointer touch-none rounded-lg bg-slate-900"
        role="img"
        aria-label={t('viewer.review.graph')}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          select(e)
        }}
        onPointerMove={(e) => {
          if (e.buttons) select(e)
        }}
      >
        {geometry.phaseBands.map((band, idx) => (
          <g key={`${band.phase}:${band.startPly}`}>
            <rect
              x={band.x}
              y={PAD}
              width={band.width}
              height={H - 2 * PAD}
              fill={PHASE_BAND_FILL[band.phase]}
              opacity={0.07}
            />
            {idx > 0 && (
              <line
                x1={band.x}
                x2={band.x}
                y1={PAD}
                y2={H - PAD}
                stroke={GRID}
                strokeDasharray="2 3"
                opacity={0.7}
              />
            )}
            {band.width >= 68 && (
              <text
                x={band.x + 6}
                y={PAD + 11}
                fill="#94a3b8"
                fontSize={9}
                opacity={0.75}
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {t(`phase.${band.phase}`)}
              </text>
            )}
          </g>
        ))}
        <line x1={PAD} x2={W - PAD} y1={evalGraphY(50)} y2={evalGraphY(50)} stroke={GRID} />
        <path d={geometry.area} fill={AREA} opacity={0.22} />
        <path d={geometry.line} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" />
        <line x1={cursorX} x2={cursorX} y1={PAD} y2={H - PAD} stroke={CURRENT} strokeWidth={2} />
        {geometry.dots.map((d) => (
          <circle
            key={d.ply}
            cx={d.cx}
            cy={d.cy}
            r={4}
            fill={d.color}
            stroke={SURFACE}
            strokeWidth={2}
          >
            <title>{d.title}</title>
          </circle>
        ))}
        {diamonds.map((diamond) => (
          <polygon
            key={`branch-${diamond.ply}`}
            points={diamond.points}
            fill={BRANCH_FILL}
            stroke={BRANCH_STROKE}
            strokeWidth={1.75}
            className="cursor-pointer"
            onPointerDown={(e) => {
              e.stopPropagation()
              onSelect(diamond.ply)
            }}
          >
            <title>
              {t('viewer.review.graphBranchMarker', {
                move: Math.max(1, Math.ceil(diamond.ply / 2)),
                count: diamond.count,
              })}
            </title>
          </polygon>
        ))}
      </svg>
    </figure>
  )
})
