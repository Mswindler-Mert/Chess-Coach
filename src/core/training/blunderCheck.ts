import { Chess, type Square } from 'chess.js'
import { uciToSan } from '../analysis/display'
import { hangingPieces } from '../analysis/hanging'
import type { Motif } from '../analysis/motifs'
import { discoveredAttacks, forkTargets } from '../analysis/tactics'
import type { GameAnalysis, MoveClass } from '../analysis/types'
import type { Color, Game } from '../games/model'
import { fenAt, type Replay } from '../games/replay'
import { checkSquares, type SquareCheck } from './hangingDrills'

const CHECK_CLASSES: ReadonlySet<MoveClass> = new Set(['mistake', 'blunder'])
const PIECE_ORDER: Record<string, number> = { k: 6, q: 5, r: 4, b: 3, n: 2, p: 1 }

/**
 * Two-step "check before you move" drill from a real game mistake/blunder where the opponent's
 * immediately preceding move created a concrete threat against one or more of the user's pieces.
 */
export interface BlunderCheckDrill {
  /** `check:${gameId}:${ply}` — stable Leitner id sharing the `puzzleProgress` table. */
  id: string
  gameId: string
  /** User's 1-based half-move where they blundered in the game. */
  ply: number
  /** Position right after the opponent's move (user to move). */
  fen: string
  /** Position right before the opponent's move. */
  fenBeforeOpp: string
  /** User's colour: the board is shown from this side. */
  color: Color
  /** The opponent's immediately preceding move that created the threat. */
  opponentMove: { uci: string; san: string; from: string; to: string }
  /** Squares of user pieces threatened by the opponent's last move. */
  threatSquares: string[]
  /** Move the user played in the real game. */
  playedSan: string
  playedUci: string
  /** Engine's best move in `fen`. */
  bestSan: string | null
  bestUci: string | null
  motifs: Motif[]
  endTime: number
}

/**
 * Finds the user's pieces threatened by the opponent's move (`oppUci`) from `fenBeforeOpp` to
 * `fenAfterOpp`: newly hanging pieces, hanging pieces directly attacked by the moved piece,
 * fork targets created by the moved piece, and discovered-attack targets.
 */
export function detectOpponentThreats(
  fenBeforeOpp: string,
  fenAfterOpp: string,
  oppUci: string,
  userColor: Color,
): string[] {
  let chessAfter: Chess
  try {
    chessAfter = new Chess(fenAfterOpp)
  } catch {
    return []
  }

  const userLetter = userColor === 'white' ? 'w' : 'b'
  const oppLetter = userColor === 'white' ? 'b' : 'w'
  const oppTo = oppUci.slice(2, 4)

  const hangingBefore = new Set(hangingPieces(fenBeforeOpp, userColor))
  const hangingAfter = hangingPieces(fenAfterOpp, userColor)
  const threatened = new Set<string>()

  for (const sq of hangingAfter) {
    if (
      !hangingBefore.has(sq) ||
      chessAfter.attackers(sq as Square, oppLetter).includes(oppTo as Square)
    ) {
      threatened.add(sq)
    }
  }

  const forks = forkTargets(fenAfterOpp, oppTo)
  if (forks.length >= 2) {
    for (const sq of forks) threatened.add(sq)
  }

  for (const disc of discoveredAttacks(fenBeforeOpp, oppUci)) {
    threatened.add(disc.target)
  }

  const entries: { square: string; rank: number }[] = []
  for (const sq of threatened) {
    const piece = chessAfter.get(sq as Square)
    if (!piece || piece.color !== userLetter) continue
    entries.push({ square: sq, rank: PIECE_ORDER[piece.type] ?? 0 })
  }
  return entries
    .sort((a, b) => b.rank - a.rank || a.square.localeCompare(b.square))
    .map((e) => e.square)
}

/**
 * Generates "check before you move" drills from one analysed game: user mistakes/blunders where
 * the opponent's preceding move created a concrete threat against the user's pieces.
 */
export function generateBlunderChecks(
  game: Game,
  replay: Replay,
  analysis: GameAnalysis,
  motifs: readonly Motif[][],
): BlunderCheckDrill[] {
  if (analysis.moves.length !== replay.moves.length) return []
  const drills: BlunderCheckDrill[] = []

  analysis.moves.forEach((move, index) => {
    if (move.color !== game.userColor) return
    if (!CHECK_CLASSES.has(move.moveClass)) return
    if (index < 1) return

    const oppReplay = replay.moves[index - 1]
    const oppAnalysis = analysis.moves[index - 1]
    if (!oppReplay || !oppAnalysis || oppAnalysis.color === game.userColor) return

    const fenBeforeOpp = fenAt(replay, index - 1)
    const fen = fenAt(replay, index)
    const threatSquares = detectOpponentThreats(fenBeforeOpp, fen, oppReplay.uci, game.userColor)
    if (threatSquares.length === 0) return

    try {
      if (new Chess(fen).moves().length === 0) return
    } catch {
      return
    }

    const bestUci = analysis.positions[index]?.bestMove ?? null
    const bestSan = bestUci ? uciToSan(fen, bestUci) : null
    const moveMotifs = motifs[index] ?? []

    drills.push({
      id: `check:${game.id}:${move.ply}`,
      gameId: game.id,
      ply: move.ply,
      fen,
      fenBeforeOpp,
      color: game.userColor,
      opponentMove: {
        uci: oppReplay.uci,
        san: oppReplay.san,
        from: oppReplay.from,
        to: oppReplay.to,
      },
      threatSquares,
      playedSan: move.san,
      playedUci: move.uci,
      bestSan,
      bestUci,
      motifs: [...moveMotifs],
      endTime: game.endTime,
    })
  })

  return drills
}

/** Step 1 check: user taps threatened square(s) or picks "no threat" (`selected = []`). */
export function checkThreatAnswer(
  selected: readonly string[],
  threatSquares: readonly string[],
): SquareCheck {
  return checkSquares(selected, threatSquares)
}

export type SafeMoveResult =
  | { status: 'illegal' }
  | {
      status: 'correct'
      reason: 'best' | 'safe'
      uci: string
      san: string
      fenAfter: string
      hangingAfter: string[]
    }
  | {
      status: 'wrong'
      uci: string
      san: string
      fenAfter: string
      hangingAfter: string[]
    }

/**
 * Step 2 check: the engine's best move OR any legal move that leaves no static hanging pieces for
 * the user (`hangingPieces(fenAfter, color)` is empty) counts as safe.
 */
export function checkSafeMove(
  drill: Pick<BlunderCheckDrill, 'fen' | 'color' | 'bestUci'>,
  moveUci: string,
): SafeMoveResult {
  let chess: Chess
  try {
    chess = new Chess(drill.fen)
  } catch {
    return { status: 'illegal' }
  }
  let move
  try {
    move = chess.move({
      from: moveUci.slice(0, 2),
      to: moveUci.slice(2, 4),
      promotion: moveUci.length > 4 ? moveUci.slice(4, 5) : 'q',
    })
  } catch {
    return { status: 'illegal' }
  }

  const fenAfter = chess.fen()
  if (drill.bestUci && move.lan === drill.bestUci) {
    return {
      status: 'correct',
      reason: 'best',
      uci: move.lan,
      san: move.san,
      fenAfter,
      hangingAfter: [],
    }
  }

  const hangingAfter = hangingPieces(fenAfter, drill.color)
  if (hangingAfter.length === 0) {
    return {
      status: 'correct',
      reason: 'safe',
      uci: move.lan,
      san: move.san,
      fenAfter,
      hangingAfter: [],
    }
  }

  return {
    status: 'wrong',
    uci: move.lan,
    san: move.san,
    fenAfter,
    hangingAfter,
  }
}
