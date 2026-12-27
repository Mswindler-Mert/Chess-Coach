import { Chess } from 'chess.js'
import type { PositionRequest } from '../analysis/analyzeGame'
import { formatScore, uciToSan } from '../analysis/display'
import { tagGame, type Motif } from '../analysis/motifs'
import type { GameAnalysis, MoveClass, Phase, PositionEval, Score } from '../analysis/types'
import { winPercent } from '../analysis/winPercent'
import { opponentOf, type Color, type Game } from '../games/model'
import { fenAt, type Replay } from '../games/replay'

/** Error classes that become puzzles. Inaccuracies are too subtle at this level. */
export const PUZZLE_CLASSES: readonly MoveClass[] = ['mistake', 'blunder']

/** A move this close to the engine's best (in win%) also solves the puzzle. */
export const ACCEPT_MARGIN = 5

/** Plies of the refutation / solution continuation lines shown after an attempt. */
const REFUTATION_PLIES = 8
const SOLUTION_PV_PLIES = 8

export interface PuzzleMove {
  uci: string
  san: string
}

/** "Find the best move": the position before one of the user's own mistakes. */
export interface Puzzle {
  /** `${gameId}:${ply}` – stable across sessions. */
  id: string
  gameId: string
  /** Half-move (1-based) of the mistake in the game. */
  ply: number
  /** Position to solve; the user is to move. */
  fen: string
  /** The game's start position and moves up to `fen`, so the engine sees repetitions. */
  startFen: string
  moves: string[]
  color: Color
  phase: Phase
  moveClass: MoveClass
  /** Why the game move was bad, main motif first (may be empty). */
  motifs: Motif[]
  /** What the user played in the game, and the engine's best move. */
  played: PuzzleMove
  solution: PuzzleMove
  /** Engine score of `fen` for the user. */
  bestScore: Score
  /** Engine PV starting with the solution move (UCI), for stepping through tactical follow-ups. */
  solutionPvUci: string[]
  /** The opponent's best reply line after the move played in the game, in SAN and UCI. */
  refutation: string[]
  refutationUci: string[]
  /** Win% the user had before and after the game move. */
  winBefore: number
  winAfter: number
  /** When the game ended (ms), for sorting and the date filter. */
  endTime: number
  /** Opponent username from the source game, for rival-specific training. */
  opponent?: string
}

export const puzzleId = (gameId: string, ply: number) => `${gameId}:${ply}`

/** Turns an engine line (UCI) into SAN, stopping at the first illegal move. */
export function pvToSan(fen: string, pv: readonly string[], maxPlies = pv.length): string[] {
  const chess = new Chess(fen)
  const line: string[] = []
  for (const uci of pv.slice(0, maxPlies)) {
    try {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
      })
      line.push(move.san)
    } catch {
      break
    }
  }
  return line
}

/** Puzzles from one analysed game: every mistake or blunder the user made. */
export function generatePuzzles(
  game: Game,
  replay: Replay,
  analysis: GameAnalysis,
  precomputedMotifs?: readonly Motif[][],
): Puzzle[] {
  if (analysis.moves.length !== replay.moves.length) return []
  const puzzles: Puzzle[] = []
  const motifs = precomputedMotifs ?? tagGame(game, replay, analysis)
  for (const move of analysis.moves) {
    if (move.color !== game.userColor || !PUZZLE_CLASSES.includes(move.moveClass)) continue
    const index = move.ply - 1
    const before: PositionEval | undefined = analysis.positions[index]
    const after: PositionEval | undefined = analysis.positions[index + 1]
    if (!before?.bestMove || !after || before.bestMove === move.uci) continue

    const fen = fenAt(replay, index)
    const solutionSan = uciToSan(fen, before.bestMove)
    if (!solutionSan) continue
    puzzles.push({
      id: puzzleId(game.id, move.ply),
      gameId: game.id,
      ply: move.ply,
      fen,
      startFen: replay.startFen,
      moves: replay.moves.slice(0, index).map((m) => m.uci),
      color: move.color,
      phase: move.phase,
      moveClass: move.moveClass,
      motifs: motifs[index] ?? [],
      played: { uci: move.uci, san: move.san },
      solution: { uci: before.bestMove, san: solutionSan },
      bestScore: before.score,
      solutionPvUci: before.pv.slice(0, SOLUTION_PV_PLIES),
      refutation: pvToSan(fenAt(replay, move.ply), after.pv, REFUTATION_PLIES),
      refutationUci: after.pv.slice(0, REFUTATION_PLIES),
      winBefore: move.winBefore,
      winAfter: move.winAfter,
      endTime: game.endTime,
      opponent: opponentOf(game).username,
    })
  }
  return puzzles
}

/** The engine request for the position after the user tries `uci`. */
export function attemptPosition(puzzle: Puzzle, uci: string, fenAfter: string): PositionRequest {
  return { startFen: puzzle.startFen, moves: [...puzzle.moves, uci], fen: fenAfter }
}

export interface AnswerResult {
  correct: boolean
  /** True when the answer is exactly the engine's move. */
  exact: boolean
  /** Win% the attempt gives away compared with the engine's best move. */
  loss: number
}

/**
 * Judges an attempt. `afterScore` is the engine score of the position after the attempt
 * (for the opponent, who is then to move); it is not needed when the attempt is the solution.
 */
export function checkAnswer(
  puzzle: Puzzle,
  uci: string,
  afterScore: Score | null,
  margin = ACCEPT_MARGIN,
): AnswerResult {
  if (uci === puzzle.solution.uci) return { correct: true, exact: true, loss: 0 }
  if (!afterScore) throw new Error('A score is needed to judge a move other than the solution')
  const best = winPercent(puzzle.bestScore)
  const attempt = 100 - winPercent(afterScore)
  const loss = Math.max(0, best - attempt)
  return { correct: loss <= margin, exact: false, loss }
}

export interface EvalComparison {
  bestEvalText: string
  attemptEvalText: string
  bestWin: number
  attemptWin: number
  /** attemptWin − bestWin (0 when exact). */
  winDiff: number
  /** (attemptCp − bestCp) / 100 from the mover's perspective when both are cp; null on mate. */
  pawnsDiff: number | null
}

/** Compares the user's attempted move evaluation against the engine's best move in `puzzle`. */
export function comparePuzzleEval(
  puzzle: Pick<Puzzle, 'bestScore' | 'color'>,
  attemptScore: Score | null,
  exact: boolean,
): EvalComparison {
  const bestEvalText = formatScore(puzzle.bestScore, puzzle.color)
  const bestWin = winPercent(puzzle.bestScore)
  if (exact || !attemptScore) {
    return {
      bestEvalText,
      attemptEvalText: bestEvalText,
      bestWin,
      attemptWin: bestWin,
      winDiff: 0,
      pawnsDiff: 0,
    }
  }
  const enemy: Color = puzzle.color === 'white' ? 'black' : 'white'
  const attemptEvalText = formatScore(attemptScore, enemy)
  const attemptWin = 100 - winPercent(attemptScore)
  const winDiff = attemptWin - bestWin
  const pawnsDiff =
    puzzle.bestScore.type === 'cp' && attemptScore.type === 'cp'
      ? (-attemptScore.value - puzzle.bestScore.value) / 100
      : null
  return { bestEvalText, attemptEvalText, bestWin, attemptWin, winDiff, pawnsDiff }
}

export interface PuzzleHistoryState {
  ids: string[]
  index: number
}

export const EMPTY_HISTORY: PuzzleHistoryState = { ids: [], index: -1 }

/** Ensures the session history points to a valid active puzzle from `queue`. */
export function resolveCurrentPuzzle(
  history: PuzzleHistoryState,
  allPuzzles: readonly Puzzle[],
  queue: readonly Puzzle[],
): { puzzle: Puzzle | null; history: PuzzleHistoryState } {
  const activeId = history.index >= 0 ? history.ids[history.index] : undefined
  if (activeId) {
    const found = allPuzzles.find((p) => p.id === activeId)
    if (found) return { puzzle: found, history }
  }
  const first = queue[0] ?? null
  if (!first) return { puzzle: null, history }
  return { puzzle: first, history: { ids: [first.id], index: 0 } }
}

/** Moves one step backward in the session puzzle history. */
export function stepHistoryPrev(history: PuzzleHistoryState): PuzzleHistoryState {
  return history.index > 0 ? { ...history, index: history.index - 1 } : history
}

/** Moves forward in session history, or appends the next unseen puzzle from `queue`. */
export function stepHistoryNext(
  history: PuzzleHistoryState,
  queue: readonly Puzzle[],
): PuzzleHistoryState {
  if (history.index >= 0 && history.index < history.ids.length - 1) {
    return { ...history, index: history.index + 1 }
  }
  const currentId = history.index >= 0 ? history.ids[history.index] : undefined
  const seen = new Set(history.ids)
  const next = queue.find((p) => !seen.has(p.id)) ?? queue.find((p) => p.id !== currentId) ?? null
  if (!next) return history
  const ids = [...history.ids, next.id]
  return { ids, index: ids.length - 1 }
}

/** Keeps `latest` if history moved (navigation or reset) since `expected` was rendered. */
export function commitHistoryIfUnchanged(
  latest: PuzzleHistoryState,
  expected: PuzzleHistoryState,
  resolved: PuzzleHistoryState,
): PuzzleHistoryState {
  return latest === expected ? resolved : latest
}

export interface PuzzleFilter {
  phase: Phase | 'all'
  color: Color | 'all'
  motif: Motif | 'all'
  opponent?: string | 'all'
}

export const ALL_PUZZLES: PuzzleFilter = { phase: 'all', color: 'all', motif: 'all' }

export function filterPuzzles(puzzles: readonly Puzzle[], filter: PuzzleFilter): Puzzle[] {
  const oppLower =
    filter.opponent && filter.opponent !== 'all' ? filter.opponent.toLowerCase() : null
  return puzzles.filter(
    (p) =>
      (filter.phase === 'all' || p.phase === filter.phase) &&
      (filter.color === 'all' || p.color === filter.color) &&
      (filter.motif === 'all' || p.motifs.includes(filter.motif)) &&
      (!oppLower || p.opponent?.toLowerCase() === oppLower),
  )
}
