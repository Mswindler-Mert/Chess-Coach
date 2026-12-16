import { Chess } from 'chess.js'
import type { MessageKey } from '../../i18n'
import type { Color } from '../games/model'
import { planPuzzles, type PuzzleProgress, type Schedulable } from './leitner'

export type MatePatternId =
  | 'back-rank'
  | 'queen-kiss'
  | 'ladder'
  | 'bishop-queen'
  | 'knight-queen'
  | 'smothered'
  | 'edge'
  | 'opening-traps'
  | 'mate-in-2'

export interface MatePatternMeta {
  readonly id: MatePatternId
  readonly titleKey: MessageKey
  readonly descKey: MessageKey
}

export interface MatePuzzle {
  readonly id: string
  readonly pattern: MatePatternId
  readonly fen: string
  /** UCI sequence: [userMove] for mate in 1, [userMove1, oppReply, userMove2] for mate in 2. */
  readonly solution: readonly string[]
  readonly mateIn: 1 | 2
  readonly hintKey: MessageKey
}

export const MATE_PROGRESS_PREFIX = 'mate:'

export function mateProgressId(puzzleId: string): string {
  return `${MATE_PROGRESS_PREFIX}${puzzleId}`
}

/** Ordered from the easiest beginner checkmates to 2-move forcing sequences. */
export const MATE_PATTERNS: readonly MatePatternMeta[] = [
  {
    id: 'back-rank',
    titleKey: 'mates.pattern.back-rank',
    descKey: 'mates.desc.back-rank',
  },
  {
    id: 'queen-kiss',
    titleKey: 'mates.pattern.queen-kiss',
    descKey: 'mates.desc.queen-kiss',
  },
  {
    id: 'ladder',
    titleKey: 'mates.pattern.ladder',
    descKey: 'mates.desc.ladder',
  },
  {
    id: 'bishop-queen',
    titleKey: 'mates.pattern.bishop-queen',
    descKey: 'mates.desc.bishop-queen',
  },
  {
    id: 'knight-queen',
    titleKey: 'mates.pattern.knight-queen',
    descKey: 'mates.desc.knight-queen',
  },
  {
    id: 'smothered',
    titleKey: 'mates.pattern.smothered',
    descKey: 'mates.desc.smothered',
  },
  {
    id: 'edge',
    titleKey: 'mates.pattern.edge',
    descKey: 'mates.desc.edge',
  },
  {
    id: 'opening-traps',
    titleKey: 'mates.pattern.opening-traps',
    descKey: 'mates.desc.opening-traps',
  },
  {
    id: 'mate-in-2',
    titleKey: 'mates.pattern.mate-in-2',
    descKey: 'mates.desc.mate-in-2',
  },
]

export const MATE_PUZZLES: readonly MatePuzzle[] = [
  // 1. Back-rank mates
  {
    id: 'back-rank-1',
    pattern: 'back-rank',
    fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    solution: ['d1d8'],
    mateIn: 1,
    hintKey: 'mates.hint.back-rank-rook',
  },
  {
    id: 'back-rank-2',
    pattern: 'back-rank',
    fen: '6k1/5ppp/8/8/8/r7/5PPP/2Q3K1 w - - 0 1',
    solution: ['c1c8'],
    mateIn: 1,
    hintKey: 'mates.hint.back-rank-queen',
  },
  {
    id: 'back-rank-3',
    pattern: 'back-rank',
    fen: '4r1k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
    solution: ['e1e8'],
    mateIn: 1,
    hintKey: 'mates.hint.back-rank-capture',
  },
  {
    id: 'back-rank-4',
    pattern: 'back-rank',
    fen: '1k6/ppp5/8/8/8/8/5PPP/4R1K1 w - - 0 1',
    solution: ['e1e8'],
    mateIn: 1,
    hintKey: 'mates.hint.back-rank-rook',
  },
  {
    id: 'back-rank-5',
    pattern: 'back-rank',
    fen: '6k1/5ppp/8/8/8/2r5/5PPP/6K1 b - - 0 1',
    solution: ['c3c1'],
    mateIn: 1,
    hintKey: 'mates.hint.back-rank-rook',
  },

  // 2. Queen + king / supported queen (kiss mate)
  {
    id: 'queen-kiss-1',
    pattern: 'queen-kiss',
    fen: '4k3/8/4K3/2Q5/8/8/8/8 w - - 0 1',
    solution: ['c5e7'],
    mateIn: 1,
    hintKey: 'mates.hint.queen-kiss-king',
  },
  {
    id: 'queen-kiss-2',
    pattern: 'queen-kiss',
    fen: '6k1/8/5P1Q/8/8/8/8/6K1 w - - 0 1',
    solution: ['h6g7'],
    mateIn: 1,
    hintKey: 'mates.hint.queen-kiss-pawn',
  },
  {
    id: 'queen-kiss-3',
    pattern: 'queen-kiss',
    fen: '8/8/8/5K1k/8/4Q3/8/8 w - - 0 1',
    solution: ['e3g5'],
    mateIn: 1,
    hintKey: 'mates.hint.queen-kiss-king',
  },
  {
    id: 'queen-kiss-4',
    pattern: 'queen-kiss',
    fen: '5r1k/5ppp/7Q/8/8/8/6R1/6K1 w - - 0 1',
    solution: ['h6g7'],
    mateIn: 1,
    hintKey: 'mates.hint.queen-kiss-rook',
  },
  {
    id: 'queen-kiss-5',
    pattern: 'queen-kiss',
    fen: '8/8/8/4q3/8/1k6/8/1K6 b - - 0 1',
    solution: ['e5b2'],
    mateIn: 1,
    hintKey: 'mates.hint.queen-kiss-king',
  },

  // 3. Two-rook / heavy-piece ladder
  {
    id: 'ladder-1',
    pattern: 'ladder',
    fen: '4k3/R7/1R6/8/8/8/8/4K3 w - - 0 1',
    solution: ['b6b8'],
    mateIn: 1,
    hintKey: 'mates.hint.ladder-rank',
  },
  {
    id: 'ladder-2',
    pattern: 'ladder',
    fen: '8/8/8/7k/8/8/6R1/4KR2 w - - 0 1',
    solution: ['f1h1'],
    mateIn: 1,
    hintKey: 'mates.hint.ladder-file',
  },
  {
    id: 'ladder-3',
    pattern: 'ladder',
    fen: 'k7/8/1R6/8/8/2Q5/8/6K1 w - - 0 1',
    solution: ['c3a3'],
    mateIn: 1,
    hintKey: 'mates.hint.ladder-queen',
  },
  {
    id: 'ladder-4',
    pattern: 'ladder',
    fen: '4k3/8/8/8/8/6r1/7r/3K4 b - - 0 1',
    solution: ['g3g1'],
    mateIn: 1,
    hintKey: 'mates.hint.ladder-rank',
  },

  // 4. Bishop + Queen diagonal mates
  {
    id: 'bishop-queen-1',
    pattern: 'bishop-queen',
    fen: '5rk1/5ppp/8/8/4Q3/3B4/5PPP/6K1 w - - 0 1',
    solution: ['e4h7'],
    mateIn: 1,
    hintKey: 'mates.hint.bishop-queen-h7',
  },
  {
    id: 'bishop-queen-2',
    pattern: 'bishop-queen',
    fen: '5rk1/5p1p/8/8/3Q4/8/1B3PPP/6K1 w - - 0 1',
    solution: ['d4g7'],
    mateIn: 1,
    hintKey: 'mates.hint.bishop-queen-g7',
  },
  {
    id: 'bishop-queen-3',
    pattern: 'bishop-queen',
    fen: '3qkb2/3ppp2/8/7Q/2B5/8/5PPP/6K1 w - - 0 1',
    solution: ['h5f7'],
    mateIn: 1,
    hintKey: 'mates.hint.bishop-queen-f7',
  },
  {
    id: 'bishop-queen-4',
    pattern: 'bishop-queen',
    fen: '1kr5/ppp5/8/8/3B4/Q7/5PPP/6K1 w - - 0 1',
    solution: ['a3a7'],
    mateIn: 1,
    hintKey: 'mates.hint.bishop-queen-a7',
  },
  {
    id: 'bishop-queen-5',
    pattern: 'bishop-queen',
    fen: '6k1/1b3ppp/8/8/4q3/8/5PPP/5RK1 b - - 0 1',
    solution: ['e4g2'],
    mateIn: 1,
    hintKey: 'mates.hint.bishop-queen-g2',
  },

  // 5. Knight + Queen mates
  {
    id: 'knight-queen-1',
    pattern: 'knight-queen',
    fen: '5rk1/5ppp/8/6NQ/8/8/5PPP/6K1 w - - 0 1',
    solution: ['h5h7'],
    mateIn: 1,
    hintKey: 'mates.hint.knight-queen-h7',
  },
  {
    id: 'knight-queen-2',
    pattern: 'knight-queen',
    fen: '5r1k/5pp1/5N2/8/4Q3/8/5PPP/6K1 w - - 0 1',
    solution: ['e4h7'],
    mateIn: 1,
    hintKey: 'mates.hint.knight-queen-h7',
  },
  {
    id: 'knight-queen-3',
    pattern: 'knight-queen',
    fen: '6k1/7p/5Q2/8/6N1/8/5PPP/6K1 w - - 0 1',
    solution: ['g4h6'],
    mateIn: 1,
    hintKey: 'mates.hint.knight-queen-knight',
  },
  {
    id: 'knight-queen-4',
    pattern: 'knight-queen',
    fen: '3qkb2/3ppp2/8/4N2Q/8/8/5PPP/6K1 w - - 0 1',
    solution: ['h5f7'],
    mateIn: 1,
    hintKey: 'mates.hint.knight-queen-f7',
  },

  // 6. Smothered mates
  {
    id: 'smothered-1',
    pattern: 'smothered',
    fen: '6rk/6pp/8/4N3/8/8/5PPP/6K1 w - - 0 1',
    solution: ['e5f7'],
    mateIn: 1,
    hintKey: 'mates.hint.smothered-corner',
  },
  {
    id: 'smothered-2',
    pattern: 'smothered',
    fen: 'kr6/pp6/8/3N4/8/8/5PPP/6K1 w - - 0 1',
    solution: ['d5c7'],
    mateIn: 1,
    hintKey: 'mates.hint.smothered-corner',
  },
  {
    id: 'smothered-3',
    pattern: 'smothered',
    fen: '3qkb2/3pnp2/8/8/4N3/8/5PPP/6K1 w - - 0 1',
    solution: ['e4d6'],
    mateIn: 1,
    hintKey: 'mates.hint.smothered-center',
  },
  {
    id: 'smothered-4',
    pattern: 'smothered',
    fen: '6k1/5ppp/8/8/4n3/8/6PP/6RK b - - 0 1',
    solution: ['e4f2'],
    mateIn: 1,
    hintKey: 'mates.hint.smothered-corner',
  },

  // 7. Edge mates (Anastasia, Arabian, Opera, King+Rook)
  {
    id: 'edge-1',
    pattern: 'edge',
    fen: '8/4N1pk/8/8/8/8/PPP5/1K2R3 w - - 0 1',
    solution: ['e1h1'],
    mateIn: 1,
    hintKey: 'mates.hint.edge-anastasia',
  },
  {
    id: 'edge-2',
    pattern: 'edge',
    fen: '7k/4R3/5N2/8/8/8/8/6K1 w - - 0 1',
    solution: ['e7h7'],
    mateIn: 1,
    hintKey: 'mates.hint.edge-arabian',
  },
  {
    id: 'edge-3',
    pattern: 'edge',
    fen: '4kb2/5p2/8/6B1/8/8/5PPP/3R2K1 w - - 0 1',
    solution: ['d1d8'],
    mateIn: 1,
    hintKey: 'mates.hint.edge-opera',
  },
  {
    id: 'edge-4',
    pattern: 'edge',
    fen: '4k3/8/4K3/8/8/8/8/R7 w - - 0 1',
    solution: ['a1a8'],
    mateIn: 1,
    hintKey: 'mates.hint.edge-king-rook',
  },

  // 8. Opening trap mates (Scholar's, Fool's, Légal's)
  {
    id: 'opening-traps-1',
    pattern: 'opening-traps',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solution: ['h5f7'],
    mateIn: 1,
    hintKey: 'mates.hint.opening-scholars',
  },
  {
    id: 'opening-traps-2',
    pattern: 'opening-traps',
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
    solution: ['d8h4'],
    mateIn: 1,
    hintKey: 'mates.hint.opening-fools',
  },
  {
    id: 'opening-traps-3',
    pattern: 'opening-traps',
    fen: 'rn1q1bnr/ppp1kB1p/3p2p1/4N3/4P3/2N5/PPPP1PPP/R1BbK2R w KQ - 1 7',
    solution: ['c3d5'],
    mateIn: 1,
    hintKey: 'mates.hint.opening-legal-1',
  },
  {
    id: 'opening-traps-4',
    pattern: 'opening-traps',
    fen: 'rn1qkbnr/ppp2p1p/3p2p1/4N3/2B1P3/2N5/PPPP1PPP/R1BbK2R w KQkq - 0 6',
    solution: ['c4f7', 'e8e7', 'c3d5'],
    mateIn: 2,
    hintKey: 'mates.hint.opening-legal-2',
  },

  // 9. Mate in 2
  {
    id: 'mate-in-2-1',
    pattern: 'mate-in-2',
    fen: 'r5k1/5ppp/8/8/8/3R4/5PPP/3R2K1 w - - 0 1',
    solution: ['d3d8', 'a8d8', 'd1d8'],
    mateIn: 2,
    hintKey: 'mates.hint.m2-back-rank',
  },
  {
    id: 'mate-in-2-2',
    pattern: 'mate-in-2',
    fen: '5r1k/6pp/7N/8/8/1Q6/5PPP/6K1 w - - 0 1',
    solution: ['b3g8', 'f8g8', 'h6f7'],
    mateIn: 2,
    hintKey: 'mates.hint.m2-philidor',
  },
  {
    id: 'mate-in-2-3',
    pattern: 'mate-in-2',
    fen: '5r1k/4N1pp/8/7Q/3R4/8/PPP5/1K6 w - - 0 1',
    solution: ['h5h7', 'h8h7', 'd4h4'],
    mateIn: 2,
    hintKey: 'mates.hint.m2-anastasia',
  },
  {
    id: 'mate-in-2-4',
    pattern: 'mate-in-2',
    fen: '8/4k3/R7/1R6/8/8/8/4K3 w - - 0 1',
    solution: ['b5b7', 'e7e8', 'a6a8'],
    mateIn: 2,
    hintKey: 'mates.hint.m2-ladder',
  },
  {
    id: 'mate-in-2-5',
    pattern: 'mate-in-2',
    fen: '4kb2/3n1p2/8/6B1/8/1Q6/5PPP/3R2K1 w - - 0 1',
    solution: ['b3b8', 'd7b8', 'd1d8'],
    mateIn: 2,
    hintKey: 'mates.hint.m2-opera',
  },
]

export interface AppliedMateMove {
  uci: string
  san: string
  from: string
  to: string
  fenAfter: string
  isCheckmate: boolean
}

export type MateMoveResult =
  | { status: 'illegal' }
  | { status: 'mate'; uci: string; san: string; fenAfter: string; exact: boolean }
  | { status: 'continue'; uci: string; san: string; fenAfter: string; exact: boolean }
  | { status: 'wrong'; uci: string; san: string; fenAfter: string }

export function sideToMove(fen: string): Color {
  return new Chess(fen).turn() === 'w' ? 'white' : 'black'
}

export function patternMeta(id: MatePatternId): MatePatternMeta {
  return MATE_PATTERNS.find((p) => p.id === id) ?? MATE_PATTERNS[0]!
}

/** Plays a UCI move on `fen`, returning move metadata or `null` if illegal. */
export function applyUciMove(fen: string, uci: string): AppliedMateMove | null {
  if (uci.length < 4) return null
  const chess = new Chess(fen)
  try {
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
    })
    return {
      uci: move.lan,
      san: move.san,
      from: move.from,
      to: move.to,
      fenAfter: chess.fen(),
      isCheckmate: chess.isCheckmate(),
    }
  } catch {
    return null
  }
}

/** Returns the UCI of a legal checkmate-in-1 move in `fen`, or `null` if none exists. */
export function findMateInOne(fen: string): string | null {
  const chess = new Chess(fen)
  for (const move of chess.moves({ verbose: true })) {
    const next = new Chess(fen)
    next.move(move)
    if (next.isCheckmate()) return move.lan
  }
  return null
}

/** True when `firstMoveUci` is not mate-in-1 itself, yet every legal reply allows mate-in-1. */
export function forcesMateInTwo(fen: string, firstMoveUci: string): boolean {
  const afterFirst = applyUciMove(fen, firstMoveUci)
  if (!afterFirst || afterFirst.isCheckmate) return false
  const oppChess = new Chess(afterFirst.fenAfter)
  const replies = oppChess.moves({ verbose: true })
  if (replies.length === 0) return false
  for (const reply of replies) {
    const afterReply = new Chess(afterFirst.fenAfter)
    afterReply.move(reply)
    if (!findMateInOne(afterReply.fen())) return false
  }
  return true
}

/**
 * Checks a user's attempt at `stepIndex` (0 for first move, 2 for second user move in mate-in-2).
 * Any move that delivers immediate checkmate is accepted as correct, even if different from the
 * canonical solution. In mate-in-2, an alternative forcing mate-in-2 move is also accepted.
 */
export function checkMateMove(
  puzzle: MatePuzzle,
  currentFen: string,
  stepIndex: number,
  attemptUci: string,
): MateMoveResult {
  const applied = applyUciMove(currentFen, attemptUci)
  if (!applied) return { status: 'illegal' }

  const expected = puzzle.solution[stepIndex]
  if (applied.isCheckmate) {
    return {
      status: 'mate',
      uci: applied.uci,
      san: applied.san,
      fenAfter: applied.fenAfter,
      exact: applied.uci === expected,
    }
  }

  if (puzzle.mateIn === 2 && stepIndex === 0) {
    if (applied.uci === expected) {
      return {
        status: 'continue',
        uci: applied.uci,
        san: applied.san,
        fenAfter: applied.fenAfter,
        exact: true,
      }
    }
    if (forcesMateInTwo(currentFen, applied.uci)) {
      return {
        status: 'continue',
        uci: applied.uci,
        san: applied.san,
        fenAfter: applied.fenAfter,
        exact: false,
      }
    }
  }

  return {
    status: 'wrong',
    uci: applied.uci,
    san: applied.san,
    fenAfter: applied.fenAfter,
  }
}

/**
 * Picks the opponent's reply in a 2-move mate: uses `preferredUci` from the solution when legal,
 * otherwise falls back to the first legal defence.
 */
export function pickOpponentReply(
  fenAfterUserMove: string,
  preferredUci?: string,
): AppliedMateMove | null {
  if (preferredUci) {
    const preferred = applyUciMove(fenAfterUserMove, preferredUci)
    if (preferred) return preferred
  }
  const chess = new Chess(fenAfterUserMove)
  const first = chess.moves({ verbose: true })[0]
  if (!first) return null
  return applyUciMove(fenAfterUserMove, first.lan)
}

/** Returns the origin square of the piece to move for the 2nd hint click. */
export function hintSquareForStep(
  puzzle: MatePuzzle,
  currentFen: string,
  stepIndex: number,
): string | null {
  const expected = puzzle.solution[stepIndex]
  if (expected && applyUciMove(currentFen, expected)) {
    return expected.slice(0, 2)
  }
  const mateUci = findMateInOne(currentFen)
  return mateUci ? mateUci.slice(0, 2) : null
}

/** Formats the puzzle's canonical solution line into SAN moves. */
export function formatSolutionSan(puzzle: MatePuzzle): string[] {
  const result: string[] = []
  let fen = puzzle.fen
  for (const uci of puzzle.solution) {
    const applied = applyUciMove(fen, uci)
    if (!applied) break
    result.push(applied.san)
    fen = applied.fenAfter
  }
  return result
}

export function isMateSolved(
  puzzleId: string,
  progress: ReadonlyMap<string, PuzzleProgress>,
): boolean {
  const rec = progress.get(mateProgressId(puzzleId))
  return Boolean(rec && rec.correct > 0)
}

export interface PatternProgressCount {
  id: MatePatternId
  solved: number
  total: number
}

export function summarizeByPattern(
  puzzles: readonly MatePuzzle[],
  progress: ReadonlyMap<string, PuzzleProgress>,
): PatternProgressCount[] {
  const counts = new Map<MatePatternId, { solved: number; total: number }>()
  for (const meta of MATE_PATTERNS) counts.set(meta.id, { solved: 0, total: 0 })
  for (const puzzle of puzzles) {
    const entry = counts.get(puzzle.pattern)
    if (!entry) continue
    entry.total++
    if (isMateSolved(puzzle.id, progress)) entry.solved++
  }
  return MATE_PATTERNS.map((meta) => {
    const entry = counts.get(meta.id) ?? { solved: 0, total: 0 }
    return { id: meta.id, solved: entry.solved, total: entry.total }
  })
}

export interface MateQueue {
  queue: MatePuzzle[]
  due: number
  fresh: number
  waiting: number
}

interface SchedulableMate extends Schedulable {
  puzzle: MatePuzzle
}

/** Plans due reviews and fresh mate puzzles using the shared Leitner scheduler. */
export function planMateQueue(
  puzzles: readonly MatePuzzle[],
  pattern: MatePatternId | 'all',
  progress: ReadonlyMap<string, PuzzleProgress>,
  now: number,
): MateQueue {
  const filtered = pattern === 'all' ? puzzles : puzzles.filter((p) => p.pattern === pattern)
  const items: SchedulableMate[] = filtered.map((puzzle, index) => ({
    id: mateProgressId(puzzle.id),
    endTime: 0,
    ply: index,
    puzzle,
  }))
  const planned = planPuzzles(items, progress, now)
  return {
    queue: planned.queue.map((item) => item.puzzle),
    due: planned.due,
    fresh: planned.fresh,
    waiting: planned.waiting,
  }
}
