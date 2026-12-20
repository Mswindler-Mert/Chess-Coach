import { Chess, type PieceSymbol, type Square } from 'chess.js'
import { isPassedPawn } from '../endgames/coach'
import type { Color } from '../games/model'
import { fenAt, type Replay } from '../games/replay'
import { buildLineSteps, describeMove } from './explainMove'
import { inspectPvOutcome } from './coachExplain'
import { MATERIAL_SWING, type Motif } from './motifs'
import type { GameAnalysis, MoveAnalysis, PositionEval } from './types'

/**
 * One-line, deterministic move comments. Pure functions: no engine calls, no storage. The result is
 * structured (kind + params); the Turkish/English wording lives in i18n (`comment.*`) and is
 * assembled in `ui/moveComment.ts`. Wording is neutral (it never says "you"), because the review
 * screen comments on both sides.
 */
export type MoveCommentKind =
  | 'checkmate'
  | 'back-rank-mate'
  | 'missed-back-rank-mate'
  | 'allowed-back-rank-mate'
  | 'missed-mate'
  | 'walked-into-mate'
  | 'stalemate-blunder'
  | 'hanging-piece'
  | 'allowed-fork'
  | 'missed-fork'
  | 'allowed-pin'
  | 'missed-pin'
  | 'allowed-skewer'
  | 'missed-skewer'
  | 'discovered-attack'
  | 'overloaded-piece'
  | 'missed-free-piece'
  | 'allowed-promotion'
  | 'missed-promotion'
  | 'blew-winning-position'
  | 'pawn-structure'
  | 'tempo-loss'
  | 'material-loss'
  | 'time-pressure'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'material-gain'
  | 'passed-pawn-push'
  | 'best-move'

export type CommentTone = 'good' | 'bad'

export interface MoveComment {
  kind: MoveCommentKind
  tone: CommentTone
  /** Piece involved (lost, won, front of pin/skewer, or 1st fork target), when known. */
  piece?: PieceSymbol
  /** Second piece involved (2nd fork target or back of pin/skewer), when known. */
  targetPiece?: PieceSymbol
  /** True when a discovered attack is also a double check. */
  doubleCheck?: boolean
  /** Square of that piece, or the file letter for `pawn-structure`. */
  square?: string
  /** Better move in SAN (for missed chances and errors). */
  move?: string
  /** Material points (P=1 … Q=9) for `material-loss` / `material-gain`. */
  points?: number
  /** Mover's win% before and after (rounded), for errors. */
  before?: number
  after?: number
}

const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 }
/** Plies of an engine line inspected for a mate pattern. */
const MATE_SEARCH_PLIES = 8

const isError = (move: MoveAnalysis) =>
  move.moveClass === 'inaccuracy' || move.moveClass === 'mistake' || move.moveClass === 'blunder'

/**
 * True when the side to move is checkmated on its own back rank: king on its home rank, one checking
 * rook or queen on that same rank, and every square in front of the king occupied by its own pieces.
 * A clear board pattern, not a heuristic.
 */
export function isBackRankMate(fen: string): boolean {
  try {
    const chess = new Chess(fen)
    if (!chess.isCheckmate()) return false
    const color = chess.turn()
    const board = chess.board()
    const homeRow = color === 'w' ? 7 : 0
    const frontRow = color === 'w' ? 6 : 1
    const row = board[homeRow]
    const kingCol = row?.findIndex((sq) => sq?.type === 'k' && sq.color === color) ?? -1
    if (kingCol < 0) return false
    const files = 'abcdefgh'
    const kingSquare = `${files[kingCol]}${color === 'w' ? 1 : 8}` as Square
    const enemy = color === 'w' ? 'b' : 'w'
    const checkers = chess.attackers(kingSquare, enemy)
    if (checkers.length !== 1) return false
    const checker = chess.get(checkers[0] as Square)
    if (!checker || (checker.type !== 'r' && checker.type !== 'q')) return false
    if (checkers[0]?.[1] !== kingSquare[1]) return false
    for (let col = kingCol - 1; col <= kingCol + 1; col++) {
      if (col < 0 || col > 7) continue
      if (board[frontRow]?.[col]?.color !== color) return false
    }
    return true
  } catch {
    return false
  }
}

/** Position at the end of `pv` when the line mates within `maxPlies`; null otherwise. */
export function mateLineEnd(
  fen: string,
  pv: readonly string[],
  maxPlies = MATE_SEARCH_PLIES,
): string | null {
  const chess = new Chess(fen)
  for (const uci of pv.slice(0, maxPlies)) {
    try {
      chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
      })
    } catch {
      return null
    }
    if (chess.isCheckmate()) return chess.fen()
  }
  return null
}

function endsInBackRankMate(fen: string, pv: readonly string[]): boolean {
  const end = mateLineEnd(fen, pv)
  return end !== null && isBackRankMate(end)
}

/** Files on which `color` has isolated doubled pawns (2+ pawns, none on a neighbouring file). */
export function isolatedDoubledFiles(fen: string, color: Color): string[] {
  const counts = new Array<number>(8).fill(0)
  const letter = color === 'white' ? 'w' : 'b'
  for (const row of new Chess(fen).board()) {
    row.forEach((sq, col) => {
      if (sq?.type === 'p' && sq.color === letter) counts[col] = (counts[col] ?? 0) + 1
    })
  }
  const files: string[] = []
  counts.forEach((n, col) => {
    if (n >= 2 && !(counts[col - 1] ?? 0) && !(counts[col + 1] ?? 0)) files.push('abcdefgh'[col]!)
  })
  return files
}

/**
 * File of newly created isolated doubled pawns after a pawn-takes-pawn move; null when the move is
 * not such a capture or creates none.
 */
export function pawnStructureDamage(fenBefore: string, uci: string, color: Color): string | null {
  try {
    const chess = new Chess(fenBefore)
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
    })
    if (move.piece !== 'p' || move.captured !== 'p' || move.isEnPassant()) return null
    const before = isolatedDoubledFiles(fenBefore, color)
    return isolatedDoubledFiles(chess.fen(), color).find((f) => !before.includes(f)) ?? null
  } catch {
    return null
  }
}

/**
 * The same knight, bishop or queen moved twice in a row in the opening, quietly (no capture, no
 * check) while it was not attacked, so it was not forced to move.
 */
export function isTempoLoss(fenBefore: string, uci: string, prevOwnUci: string | null): boolean {
  if (!prevOwnUci || prevOwnUci.slice(2, 4) !== uci.slice(0, 2)) return false
  try {
    const chess = new Chess(fenBefore)
    const from = uci.slice(0, 2) as Square
    const piece = chess.get(from)
    if (!piece || (piece.type !== 'n' && piece.type !== 'b' && piece.type !== 'q')) return false
    const enemy = piece.color === 'w' ? 'b' : 'w'
    if (chess.inCheck() || chess.attackers(from, enemy).length > 0) return false
    const move = chess.move({
      from,
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
    })
    return !move.isCapture() && !chess.inCheck()
  } catch {
    return false
  }
}

export interface MoveCommentInput {
  move: MoveAnalysis
  before: PositionEval
  after: PositionEval
  fenBefore: string
  fenAfter: string
  motifs: readonly Motif[]
  /** The mover's previous move (UCI), if any. */
  prevOwnUci: string | null
}

function bestSan(input: MoveCommentInput): string | undefined {
  const best = input.before.bestMove
  return best ? describeMove(input.fenBefore, best)?.san : undefined
}

function lineOutcome(fen: string, pv: readonly string[], color: Color) {
  return inspectPvOutcome(fen, buildLineSteps(fen, pv, 4), color)
}

/** One comment for a move, or null when there is nothing clear worth saying. */
export function commentMove(input: MoveCommentInput): MoveComment | null {
  const { move, before, after, fenBefore, fenAfter, motifs, prevOwnUci } = input
  const win = { before: Math.round(move.winBefore), after: Math.round(move.winAfter) }
  const bad = (comment: Omit<MoveComment, 'tone'>): MoveComment => ({ ...comment, tone: 'bad' })

  // Mate delivered or winning position thrown into stalemate: always worth saying.
  try {
    const chessAfter = new Chess(fenAfter)
    if (chessAfter.isCheckmate()) {
      return {
        kind: isBackRankMate(fenAfter) ? 'back-rank-mate' : 'checkmate',
        tone: 'good',
      }
    }
    if (chessAfter.isStalemate() && move.winBefore >= 70) {
      return bad({ kind: 'stalemate-blunder', move: bestSan(input), ...win })
    }
  } catch {
    return null
  }

  if (!isError(move)) return goodMoveComment(input)

  const has = (m: Motif) => motifs.includes(m)
  const better = bestSan(input)

  if (has('walked-into-mate')) {
    return bad({
      kind: endsInBackRankMate(fenAfter, after.pv) ? 'allowed-back-rank-mate' : 'walked-into-mate',
    })
  }
  if (has('missed-mate')) {
    return bad({
      kind: endsInBackRankMate(fenBefore, before.pv) ? 'missed-back-rank-mate' : 'missed-mate',
      move: better,
    })
  }

  const outcome = lineOutcome(fenAfter, after.pv, move.color)
  const bestPv = before.pv.length > 0 ? before.pv : before.bestMove ? [before.bestMove] : []
  const bestOutcome = () => lineOutcome(fenBefore, bestPv, move.color)

  if (has('hanging-piece')) {
    return bad({
      kind: 'hanging-piece',
      piece: outcome?.lostPiece?.piece,
      square: outcome?.lostPiece?.square,
      move: better,
    })
  }
  if (has('allowed-fork')) {
    const t = outcome?.tactic
    return bad({
      kind: 'allowed-fork',
      piece: t?.kind === 'fork' ? t.targets[0]?.piece : undefined,
      targetPiece: t?.kind === 'fork' ? t.targets[1]?.piece : undefined,
      move: better,
    })
  }
  if (has('allowed-pin')) {
    const t = outcome?.tactic
    return bad({
      kind: 'allowed-pin',
      piece: t?.kind === 'pin' ? t.front.piece : undefined,
      square: t?.kind === 'pin' ? t.front.square : undefined,
      targetPiece: t?.kind === 'pin' ? t.back.piece : undefined,
      move: better,
    })
  }
  if (has('allowed-skewer')) {
    const t = outcome?.tactic
    return bad({
      kind: 'allowed-skewer',
      piece: t?.kind === 'skewer' ? t.front.piece : undefined,
      targetPiece: t?.kind === 'skewer' ? t.back.piece : undefined,
      move: better,
    })
  }
  if (has('discovered-attack')) {
    const afterTactic = outcome?.tactic?.kind === 'discovered-attack' ? outcome.tactic : null
    const bTactic = afterTactic ? null : bestOutcome()?.tactic
    const disc = afterTactic ?? (bTactic?.kind === 'discovered-attack' ? bTactic : null)
    return bad({
      kind: 'discovered-attack',
      doubleCheck: disc?.doubleCheck || undefined,
      piece: disc?.target?.piece,
      square: disc?.target?.square,
      move: better,
    })
  }
  if (has('overloaded-piece')) return bad({ kind: 'overloaded-piece', move: better })
  if (has('missed-free-piece')) {
    const bestDetails = before.bestMove ? describeMove(fenBefore, before.bestMove) : null
    return bad({
      kind: 'missed-free-piece',
      piece: bestDetails?.captured ?? undefined,
      square: bestDetails?.captured ? bestDetails.to : undefined,
      move: better,
    })
  }
  if (has('missed-fork')) {
    const t = bestOutcome()?.tactic
    return bad({
      kind: 'missed-fork',
      piece: t?.kind === 'fork' ? t.targets[0]?.piece : undefined,
      targetPiece: t?.kind === 'fork' ? t.targets[1]?.piece : undefined,
      move: better,
    })
  }
  if (has('missed-pin')) {
    const t = bestOutcome()?.tactic
    return bad({
      kind: 'missed-pin',
      piece: t?.kind === 'pin' ? t.front.piece : undefined,
      square: t?.kind === 'pin' ? t.front.square : undefined,
      targetPiece: t?.kind === 'pin' ? t.back.piece : undefined,
      move: better,
    })
  }
  if (has('missed-skewer')) {
    const t = bestOutcome()?.tactic
    return bad({
      kind: 'missed-skewer',
      piece: t?.kind === 'skewer' ? t.front.piece : undefined,
      targetPiece: t?.kind === 'skewer' ? t.back.piece : undefined,
      move: better,
    })
  }
  if (move.phase === 'endgame') {
    const oppFirst = after.pv[0]
    if (oppFirst && oppFirst.length === 5 && describeMove(fenAfter, oppFirst)?.promotion) {
      return bad({ kind: 'allowed-promotion', move: better })
    }
    if (
      before.bestMove &&
      before.bestMove.length === 5 &&
      move.uci.length !== 5 &&
      describeMove(fenBefore, before.bestMove)?.promotion
    ) {
      return bad({ kind: 'missed-promotion', move: better })
    }
  }
  if (has('blew-winning-position')) {
    return bad({ kind: 'blew-winning-position', move: better, ...win })
  }

  // Quiet-move signals only fire when nothing tactical explains the error.
  if (motifs.length === 0 || (motifs.length === 1 && has('time-pressure'))) {
    const file = pawnStructureDamage(fenBefore, move.uci, move.color)
    if (file) return bad({ kind: 'pawn-structure', square: file, move: better })
    if (move.phase === 'opening' && isTempoLoss(fenBefore, move.uci, prevOwnUci)) {
      return bad({ kind: 'tempo-loss', piece: pieceAt(fenBefore, move.uci), move: better })
    }
    if (outcome && outcome.netMaterialDelta <= -MATERIAL_SWING) {
      return bad({ kind: 'material-loss', points: -outcome.netMaterialDelta, move: better })
    }
  }
  if (has('time-pressure')) return bad({ kind: 'time-pressure', move: better })
  return bad({ kind: move.moveClass as 'inaccuracy' | 'mistake' | 'blunder', move: better, ...win })
}

function pieceAt(fen: string, uci: string): PieceSymbol | undefined {
  try {
    return new Chess(fen).get(uci.slice(0, 2) as Square)?.type
  } catch {
    return undefined
  }
}

/** Comments for the engine's best move: material gain, passed pawn push in endgame, or forcing check. */
function goodMoveComment(input: MoveCommentInput): MoveComment | null {
  const { move, before, fenBefore, fenAfter } = input
  if (move.moveClass !== 'best') return null
  const details = describeMove(fenBefore, move.uci)
  if (!details) return null
  const outcome = lineOutcome(fenBefore, before.pv.length > 0 ? before.pv : [move.uci], move.color)
  if (outcome && outcome.netMaterialDelta >= MATERIAL_SWING && outcome.wonPiece) {
    return {
      kind: 'material-gain',
      tone: 'good',
      piece: outcome.wonPiece.piece,
      square: outcome.wonPiece.square,
      points: outcome.netMaterialDelta,
    }
  }
  if (details.captured && (VALUES[details.captured] ?? 0) >= MATERIAL_SWING) {
    return { kind: 'material-gain', tone: 'good', piece: details.captured, square: details.to }
  }
  if (
    move.phase === 'endgame' &&
    move.winAfter >= 60 &&
    details.piece === 'p' &&
    isPassedPawn(fenAfter, details.to)
  ) {
    return { kind: 'passed-pawn-push', tone: 'good', square: details.to }
  }
  // A forcing best move that keeps a clearly better position.
  if (details.check && move.winAfter >= 60) return { kind: 'best-move', tone: 'good' }
  return null
}

/** Comments for every move of an analysed game (index = ply − 1); null where there is nothing to say. */
export function commentGame(
  replay: Replay,
  analysis: GameAnalysis,
  motifs: readonly (readonly Motif[])[],
): (MoveComment | null)[] {
  if (analysis.moves.length !== replay.moves.length) return analysis.moves.map(() => null)
  return analysis.moves.map((move, index) => {
    const before = analysis.positions[index]
    const after = analysis.positions[index + 1]
    if (!before || !after) return null
    try {
      return commentMove({
        move,
        before,
        after,
        fenBefore: fenAt(replay, index),
        fenAfter: fenAt(replay, index + 1),
        motifs: motifs[index] ?? [],
        prevOwnUci: replay.moves[index - 2]?.uci ?? null,
      })
    } catch {
      return null
    }
  })
}
