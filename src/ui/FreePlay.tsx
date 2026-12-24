import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'
import { sideToMove, terminalEval } from '../core/analysis/analyzeGame'
import type { LineStep } from '../core/analysis/explainMove'
import { legalTargetsFrom, tryPlayExploreMove } from '../core/analysis/explore'
import {
  deleteVariationBranch,
  getActiveVariationLine,
  getActiveVariationPath,
  getBranchesAtPly,
  playVariationLine,
  playVariationMove,
  selectVariationNode,
  stepVariationTo,
  variationFromLine,
  type VariationTree,
} from '../core/analysis/variationTree'
import type { Color } from '../core/games/model'
import { t } from '../i18n'
import { EvalBar } from './EvalBar'
import { candidateArrows, useLiveExplore } from './explore'
import { ExplorePanel } from './ExplorePanel'
import { playMoveSan, playSound } from './sound'
import { useBoardColors } from './theme'

const LAST_MOVE_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.35)' }
const SELECTED_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.55)' }
const TARGET_STYLE: CSSProperties = {
  background: 'radial-gradient(circle, rgba(15, 23, 42, 0.35) 22%, transparent 24%)',
}

/**
 * Free analysis after a lesson: the lesson's own moves are the first branch, so the user can go
 * back to any of them and try something else, with the engine's candidates on the board.
 */
export function FreePlay({
  startFen,
  moves,
  orientation,
  onExit,
}: {
  startFen: string
  /** The finished line, in UCI. */
  moves: readonly string[]
  orientation: Color
  onExit: () => void
}) {
  const boardColors = useBoardColors()
  const [tree, setTree] = useState<VariationTree>(() => openLine(startFen, moves))
  const [selected, setSelected] = useState<string | null>(null)

  const line = useMemo(() => getActiveVariationLine(tree), [tree])
  const node = line && line.cursor > 0 ? line.nodes[line.cursor - 1]! : null
  const fen = node?.fenAfter ?? line?.anchorFen ?? startFen
  const request = useMemo(
    () =>
      line
        ? {
            startFen: line.anchorFen,
            moves: line.nodes.slice(0, line.cursor).map((n) => n.uci),
            fen,
          }
        : null,
    [line, fen],
  )
  const terminal = useMemo(() => terminalEval(fen), [fen])
  const { live, barEval } = useLiveExplore(request, terminal)
  const targets = useMemo(() => (selected ? legalTargetsFrom(fen, selected) : []), [fen, selected])
  const turnPrefix = sideToMove(fen) === 'white' ? 'w' : 'b'
  const bar = terminal ? { score: terminal.score, sideToMove: sideToMove(fen) } : barEval
  const candidates = !terminal && live?.fen === fen ? live.candidates : []

  function show(next: VariationTree, forward: boolean) {
    setSelected(null)
    const san = getActiveVariationPath(next).at(-1)?.san
    if (forward && san) playMoveSan(san)
    else playSound('move')
    setTree(next)
  }

  function stepTo(cursor: number) {
    if (!line) return
    const next = stepVariationTo(tree, cursor)
    if (next !== tree) show(next, cursor > line.cursor)
  }

  function tryMove(from: string, to: string): boolean {
    const step = tryPlayExploreMove(fen, from, to)
    if (!step || !line) return false
    show(playVariationMove(tree, line.anchorPly, fen, step.move.uci), true)
    return true
  }

  function playLine(steps: readonly LineStep[]) {
    if (!line || steps.length === 0) return
    const ucis = steps.map((s) => s.move.uci)
    show(playVariationLine(tree, line.anchorPly, fen, ucis), true)
  }

  function deleteBranch(nodeId: string) {
    const next = deleteVariationBranch(tree, nodeId)
    // Without its last branch there is nothing to show: start over from the lesson's line.
    show(getActiveVariationLine(next) ? next : openLine(startFen, moves), false)
  }

  function onSquareClick(square: string, pieceType: string | undefined) {
    if (selected && targets.includes(square) && tryMove(selected, square)) return
    setSelected(square !== selected && pieceType?.startsWith(turnPrefix) ? square : null)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || !line) return
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      e.preventDefault()
      stepTo(line.cursor + (e.key === 'ArrowLeft' ? -1 : 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const squareStyles: Record<string, CSSProperties> = {}
  if (node) {
    squareStyles[node.from] = LAST_MOVE_STYLE
    squareStyles[node.to] = LAST_MOVE_STYLE
  }
  if (selected) {
    squareStyles[selected] = SELECTED_STYLE
    for (const square of targets) squareStyles[square] = TARGET_STYLE
  }

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      <div className="flex w-full max-w-[560px] items-stretch gap-2 self-center lg:w-[54%] lg:shrink-0 lg:self-start">
        <EvalBar
          score={bar?.score ?? { type: 'cp', value: 0 }}
          sideToMove={bar?.sideToMove ?? 'white'}
          orientation={orientation}
        />
        <div className="club-board-frame min-w-0 flex-1">
          <div className="aspect-square w-full touch-none select-none overflow-hidden rounded-[6px]">
            <Chessboard
              options={{
                id: 'free-play-board',
                position: fen,
                boardOrientation: orientation,
                allowDragging: true,
                canDragPiece: ({ piece }) => piece.pieceType.startsWith(turnPrefix),
                onPieceDrop: ({ sourceSquare, targetSquare }) =>
                  targetSquare ? tryMove(sourceSquare, targetSquare) : false,
                onSquareClick: ({ piece, square }) => onSquareClick(square, piece?.pieceType),
                arrows: candidateArrows(candidates),
                allowDrawingArrows: false,
                squareStyles,
                animationDurationInMs: 160,
                ...boardColors,
              }}
            />
          </div>
        </div>
      </div>
      <aside className="flex min-w-0 flex-1 flex-col gap-3">
        <p className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm leading-relaxed text-slate-200">
          {t('openings.free.intro')}
        </p>
        {line && (
          <ExplorePanel
            tree={tree}
            line={line}
            siblingBranches={getBranchesAtPly(tree, line.anchorPly)}
            boardFen={fen}
            live={live}
            terminal={terminal}
            onStep={stepTo}
            onSelectNode={(id) => show(selectVariationNode(tree, id), true)}
            onDeleteBranch={deleteBranch}
            onPlayLine={playLine}
            onExit={onExit}
            exitText={t('openings.free.exit')}
          />
        )}
      </aside>
    </div>
  )
}

/** Opens the line at its end, or one move earlier when it ends in mate and nothing is left to try. */
function openLine(startFen: string, moves: readonly string[]): VariationTree {
  const tree = variationFromLine(startFen, moves, moves.length)
  const end = getActiveVariationPath(tree).at(-1)
  return end && terminalEval(end.fenAfter) ? stepVariationTo(tree, moves.length - 1) : tree
}
