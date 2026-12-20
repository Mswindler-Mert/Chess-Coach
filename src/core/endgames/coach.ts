import { Chess, type PieceSymbol, type Square } from 'chess.js'
import { describeMove } from '../analysis/explainMove'
import { hangingPieces, staticExchange } from '../analysis/hanging'
import type { Color } from '../games/model'
import type { EndgameGoal } from './curriculum'

export type EndgameHintKind =
  | 'checkmate'
  | 'promotes-pawn'
  | 'takes-opposition'
  | 'enters-pawn-square'
  | 'pushes-passed-pawn'
  | 'captures-material'
  | 'cuts-off-king'
  | 'checks-from-behind'
  | 'rook-behind-pawn'
  | 'pushes-king-to-edge'
  | 'activates-king'
  | 'improves-position'

export interface EndgameHintExplanation {
  kind: EndgameHintKind
  piece?: PieceSymbol
  square?: string
  targetSquare?: string
  file?: string
  rank?: string
}

export type EndgameMoveNoteKind =
  | 'hung-piece'
  | 'stalemate-risk'
  | 'left-pawn-square'
  | 'lost-opposition'
  | 'blocked-passed-pawn'
  | 'took-opposition'
  | 'entered-pawn-square'
  | 'pushed-passed-pawn'
  | 'cut-off-king'
  | 'activated-king'

export interface EndgameMoveNote {
  kind: EndgameMoveNoteKind
  piece?: PieceSymbol
  square?: string
  targetSquare?: string
}

const FILES = 'abcdefgh'
const PIECE_VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

interface Coords {
  file: number
  rank: number
}

function squareToCoords(square: string): Coords | null {
  if (square.length !== 2) return null
  const file = FILES.indexOf(square[0]!)
  const rank = Number(square[1]) - 1
  if (file < 0 || file > 7 || !Number.isInteger(rank) || rank < 0 || rank > 7) return null
  return { file, rank }
}

function coordsToSquare(file: number, rank: number): Square {
  return `${FILES[file]}${rank + 1}` as Square
}

function toLetter(color: Color): 'w' | 'b' {
  return color === 'white' ? 'w' : 'b'
}

function opposite(color: Color): Color {
  return color === 'white' ? 'black' : 'white'
}

function findKingSquare(chess: Chess, color: Color): string | null {
  const letter = toLetter(color)
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.type === 'k' && cell.color === letter) return cell.square
    }
  }
  return null
}

function chebyshev(a: Coords, b: Coords): number {
  return Math.max(Math.abs(a.file - b.file), Math.abs(a.rank - b.rank))
}

function onlyKingsAndPawns(chess: Chess): boolean {
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.type !== 'k' && cell.type !== 'p') return false
    }
  }
  return true
}

/**
 * True when the two kings stand on the same file or same rank with exactly 1 empty square
 * between them (Manhattan distance = 2, Chebyshev distance = 2).
 */
export function hasDirectOpposition(fen: string): boolean {
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return false
  }
  const wk = findKingSquare(chess, 'white')
  const bk = findKingSquare(chess, 'black')
  if (!wk || !bk) return false
  const w = squareToCoords(wk)
  const b = squareToCoords(bk)
  if (!w || !b) return false
  const df = Math.abs(w.file - b.file)
  const dr = Math.abs(w.rank - b.rank)
  if (!((df === 0 && dr === 2) || (dr === 0 && df === 2))) return false
  const mid = coordsToSquare((w.file + b.file) / 2, (w.rank + b.rank) / 2)
  return !chess.get(mid)
}

/**
 * True when a pawn on `square` has no enemy pawns ahead of it on its own file or adjacent files.
 */
export function isPassedPawn(fen: string, square: string): boolean {
  const coords = squareToCoords(square)
  if (!coords) return false
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return false
  }
  const pawn = chess.get(square as Square)
  if (!pawn || pawn.type !== 'p') return false
  const enemyLetter = pawn.color === 'w' ? 'b' : 'w'
  const dir = pawn.color === 'w' ? 1 : -1

  for (let r = coords.rank + dir; r >= 0 && r <= 7; r += dir) {
    for (let f = Math.max(0, coords.file - 1); f <= Math.min(7, coords.file + 1); f++) {
      const cell = chess.get(coordsToSquare(f, r))
      if (cell && cell.type === 'p' && cell.color === enemyLetter) return false
    }
  }
  return true
}

function kingInPawnSquare(
  chess: Chess,
  defenderColor: Color,
  pawnSquare: string,
  includeTurnBonus: boolean,
): boolean {
  const pawnCoords = squareToCoords(pawnSquare)
  if (!pawnCoords) return false
  const defenderLetter = toLetter(defenderColor)
  const pawn = chess.get(pawnSquare as Square)
  if (!pawn || pawn.type !== 'p' || pawn.color === defenderLetter) return false

  const kingSq = findKingSquare(chess, defenderColor)
  if (!kingSq) return false
  const kingCoords = squareToCoords(kingSq)
  if (!kingCoords) return false

  const promoRank = pawn.color === 'w' ? 7 : 0
  const startRank = pawn.color === 'w' ? 1 : 6
  const pawnSteps = pawnCoords.rank === startRank ? 5 : Math.abs(promoRank - pawnCoords.rank)
  const kingDist = Math.max(
    Math.abs(kingCoords.file - pawnCoords.file),
    Math.abs(kingCoords.rank - promoRank),
  )
  const turnBonus = includeTurnBonus && chess.turn() === defenderLetter ? 1 : 0
  return kingDist <= pawnSteps + turnBonus
}

/**
 * Applies the rule of the square (accounting for whose turn it is, and that a pawn on its
 * starting rank can advance 2 squares on its first step) to check whether `defenderColor`'s king
 * can catch the enemy pawn on `pawnSquare`.
 */
export function isKingInPawnSquare(fen: string, defenderColor: Color, pawnSquare: string): boolean {
  try {
    return kingInPawnSquare(new Chess(fen), defenderColor, pawnSquare, true)
  } catch {
    return false
  }
}

/** Distance (0..3) from the nearest board edge (`min(file, 7-file, rank, 7-rank)`). */
export function kingEdgeDistance(square: string): number {
  const coords = squareToCoords(square)
  if (!coords) return 0
  return Math.min(coords.file, 7 - coords.file, coords.rank, 7 - coords.rank)
}

/**
 * Rough bounding area (1..64) of the rectangle the `targetKingColor` king is restricted to by
 * opposing rooks and queens along ranks and files. Smaller values mean tighter restriction.
 */
export function rookCutOffBox(fen: string, targetKingColor: Color): number {
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return 64
  }
  const kingSq = findKingSquare(chess, targetKingColor)
  if (!kingSq) return 64
  const k = squareToCoords(kingSq)
  if (!k) return 64

  const attackerLetter = toLetter(opposite(targetKingColor))
  let minF = 0
  let maxF = 7
  let minR = 0
  let maxR = 7

  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== attackerLetter) continue
      if (cell.type !== 'r' && cell.type !== 'q') continue
      const c = squareToCoords(cell.square)
      if (!c) continue
      if (c.file < k.file) minF = Math.max(minF, c.file + 1)
      else if (c.file > k.file) maxF = Math.min(maxF, c.file - 1)
      if (c.rank < k.rank) minR = Math.max(minR, c.rank + 1)
      else if (c.rank > k.rank) maxR = Math.min(maxR, c.rank - 1)
    }
  }

  const width = Math.max(0, maxF - minF + 1)
  const height = Math.max(0, maxR - minR + 1)
  return width * height
}

function listPassedPawns(fen: string, pawnColor?: Color): { square: string; color: Color }[] {
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return []
  }
  const wanted = pawnColor ? toLetter(pawnColor) : null
  const result: { square: string; color: Color }[] = []
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.type !== 'p') continue
      if (wanted && cell.color !== wanted) continue
      if (isPassedPawn(fen, cell.square)) {
        result.push({ square: cell.square, color: cell.color === 'w' ? 'white' : 'black' })
      }
    }
  }
  return result
}

function isBehindPawnOnFile(rookSquare: string, pawnSquare: string, pawnColor: Color): boolean {
  const r = squareToCoords(rookSquare)
  const p = squareToCoords(pawnSquare)
  if (!r || !p || r.file !== p.file) return false
  return pawnColor === 'white' ? r.rank < p.rank : r.rank > p.rank
}

function isCheckFromBehindPawn(
  fenAfter: string,
  rookSquare: string,
  enemyColor: Color,
): string | null {
  let chess: Chess
  try {
    chess = new Chess(fenAfter)
  } catch {
    return null
  }
  const enemyKingSq = findKingSquare(chess, enemyColor)
  if (!enemyKingSq) return null
  const r = squareToCoords(rookSquare)
  const k = squareToCoords(enemyKingSq)
  if (!r || !k || r.file !== k.file) return null

  const enemyPassed = listPassedPawns(fenAfter, enemyColor)
  for (const pawn of enemyPassed) {
    const p = squareToCoords(pawn.square)
    if (!p) continue
    const behind =
      enemyColor === 'white'
        ? r.rank < p.rank && r.rank < k.rank
        : r.rank > p.rank && r.rank > k.rank
    if (behind) return pawn.square
  }
  return null
}

function forcesKingCloserToEdge(fenBefore: string, fenAfter: string, enemyColor: Color): boolean {
  let before: Chess
  let after: Chess
  try {
    before = new Chess(fenBefore)
    after = new Chess(fenAfter)
  } catch {
    return false
  }
  const enemyKingSq = findKingSquare(before, enemyColor)
  if (!enemyKingSq) return false
  const edgeBefore = kingEdgeDistance(enemyKingSq)
  if (edgeBefore <= 0) return false
  if (!after.inCheck()) return false

  const replies = after.moves({ verbose: true })
  if (replies.length === 0) return false
  const kingReplies = replies.filter((m) => m.piece === 'k')
  if (kingReplies.length !== replies.length) return false
  return kingReplies.every((m) => kingEdgeDistance(m.to) < edgeBefore)
}

function isKingActivation(fenBefore: string, from: string, to: string, color: Color): boolean {
  const fromC = squareToCoords(from)
  const toC = squareToCoords(to)
  if (!fromC || !toC) return false

  if (kingEdgeDistance(to) > kingEdgeDistance(from)) return true

  try {
    const chess = new Chess(fenBefore)
    const enemyKingSq = findKingSquare(chess, opposite(color))
    if (enemyKingSq) {
      const ek = squareToCoords(enemyKingSq)
      if (ek && chebyshev(toC, ek) < chebyshev(fromC, ek)) return true
    }
    const passed = listPassedPawns(fenBefore)
    for (const p of passed) {
      const pc = squareToCoords(p.square)
      if (pc && chebyshev(toC, pc) < chebyshev(fromC, pc)) return true
    }
  } catch {
    return false
  }
  return false
}

function tookDirectOpposition(
  fenBefore: string,
  fenAfter: string,
  piece: PieceSymbol,
  isCheck: boolean,
  isCapture: boolean,
): boolean {
  if (!hasDirectOpposition(fenAfter)) return false
  try {
    if (!onlyKingsAndPawns(new Chess(fenBefore))) return false
  } catch {
    return false
  }
  if (piece === 'k' && !hasDirectOpposition(fenBefore)) return true
  if (piece === 'p' && !isCheck && !isCapture && hasDirectOpposition(fenBefore)) return true
  return false
}

function enteredEnemyPawnSquare(
  fenBefore: string,
  fenAfter: string,
  color: Color,
  piece: PieceSymbol,
): string | null {
  if (piece !== 'k') return null
  const enemy = opposite(color)
  const enemyPassed = listPassedPawns(fenBefore, enemy)
  if (enemyPassed.length === 0) return null
  let before: Chess
  let after: Chess
  try {
    before = new Chess(fenBefore)
    after = new Chess(fenAfter)
  } catch {
    return null
  }
  for (const pawn of enemyPassed) {
    const wasInStatic = kingInPawnSquare(before, color, pawn.square, false)
    const isNowIn = kingInPawnSquare(after, color, pawn.square, true)
    if (!wasInStatic && isNowIn) return pawn.square
  }
  return null
}

/**
 * Explains WHY Stockfish's suggested endgame move (`bestUci`) works using pure chess heuristics.
 */
export function explainEndgameHint(input: {
  fen: string
  bestUci: string
  goal: EndgameGoal
  color: Color
}): EndgameHintExplanation | null {
  const { fen, bestUci, color } = input
  const move = describeMove(fen, bestUci)
  if (!move) return null
  const enemy = opposite(color)

  if (move.checkmate) {
    return { kind: 'checkmate', piece: move.piece, square: move.to }
  }
  if (move.promotion) {
    return { kind: 'promotes-pawn', piece: move.promotion, square: move.to }
  }
  if (tookDirectOpposition(fen, move.fenAfter, move.piece, move.check, move.captured !== null)) {
    return { kind: 'takes-opposition', piece: move.piece, square: move.to }
  }

  const enteredPawn = enteredEnemyPawnSquare(fen, move.fenAfter, color, move.piece)
  if (enteredPawn) {
    return {
      kind: 'enters-pawn-square',
      piece: 'k',
      square: move.to,
      targetSquare: enteredPawn,
    }
  }

  if (move.piece === 'p' && isPassedPawn(move.fenAfter, move.to)) {
    return { kind: 'pushes-passed-pawn', piece: 'p', square: move.to }
  }

  if (move.captured) {
    const seeBack = staticExchange(move.fenAfter, move.to, enemy)
    const gained = PIECE_VALUES[move.captured] - seeBack
    if (gained >= 0) {
      return { kind: 'captures-material', piece: move.captured, square: move.to }
    }
  }

  if (move.piece === 'r' && move.check) {
    const behindPawn = isCheckFromBehindPawn(move.fenAfter, move.to, enemy)
    if (behindPawn) {
      return {
        kind: 'checks-from-behind',
        piece: 'r',
        square: move.to,
        targetSquare: behindPawn,
      }
    }
  }

  if (
    (move.piece === 'r' || move.piece === 'q') &&
    !move.check &&
    rookCutOffBox(move.fenAfter, enemy) < rookCutOffBox(fen, enemy) &&
    !hangingPieces(move.fenAfter, color).includes(move.to)
  ) {
    return {
      kind: 'cuts-off-king',
      piece: move.piece,
      square: move.to,
      file: move.to[0],
      rank: move.to[1],
    }
  }

  if (move.piece === 'r') {
    const passed = listPassedPawns(move.fenAfter)
    for (const p of passed) {
      if (
        isBehindPawnOnFile(move.to, p.square, p.color) &&
        !isBehindPawnOnFile(move.from, p.square, p.color)
      ) {
        return {
          kind: 'rook-behind-pawn',
          piece: 'r',
          square: move.to,
          targetSquare: p.square,
        }
      }
    }
  }

  if (forcesKingCloserToEdge(fen, move.fenAfter, enemy)) {
    return { kind: 'pushes-king-to-edge', piece: move.piece, square: move.to }
  }

  if (move.piece === 'k' && isKingActivation(fen, move.from, move.to, color)) {
    return { kind: 'activates-king', piece: 'k', square: move.to }
  }

  return { kind: 'improves-position', piece: move.piece, square: move.to }
}

function userCouldTakeOpposition(fenBefore: string): boolean {
  let chess: Chess
  try {
    chess = new Chess(fenBefore)
  } catch {
    return false
  }
  for (const m of chess.moves({ verbose: true })) {
    if (m.piece !== 'k' && m.piece !== 'p') continue
    const sim = new Chess(fenBefore)
    try {
      const played = sim.move(m)
      if (
        tookDirectOpposition(
          fenBefore,
          sim.fen(),
          played.piece,
          sim.inCheck(),
          played.captured !== undefined,
        )
      ) {
        return true
      }
    } catch {
      continue
    }
  }
  return false
}

function opponentCanTakeOpposition(fenAfter: string): boolean {
  let chess: Chess
  try {
    chess = new Chess(fenAfter)
  } catch {
    return false
  }
  for (const m of chess.moves({ verbose: true })) {
    if (m.piece !== 'k') continue
    const sim = new Chess(fenAfter)
    try {
      sim.move(m)
      if (hasDirectOpposition(sim.fen())) return true
    } catch {
      continue
    }
  }
  return false
}

function blockedOwnPassedPawn(
  fenBefore: string,
  moveTo: string,
  movePiece: PieceSymbol,
  wasCapture: boolean,
  color: Color,
): string | null {
  if (movePiece === 'p' || wasCapture) return null
  const toC = squareToCoords(moveTo)
  if (!toC) return null
  const dir = color === 'white' ? 1 : -1
  const pawnRank = toC.rank - dir
  if (pawnRank < 0 || pawnRank > 7) return null
  const pawnSq = coordsToSquare(toC.file, pawnRank)
  let chess: Chess
  try {
    chess = new Chess(fenBefore)
  } catch {
    return null
  }
  const cell = chess.get(pawnSq)
  if (!cell || cell.type !== 'p' || cell.color !== toLetter(color)) return null
  return isPassedPawn(fenBefore, pawnSq) ? pawnSq : null
}

/**
 * Produces a concrete coaching note right after a user move in an endgame exercise, or null
 * when generic evaluation feedback is cleaner than guessing.
 */
export function explainEndgameMoveFeedback(input: {
  fenBefore: string
  uci: string
  goal: EndgameGoal
  color: Color
  isGood: boolean
}): EndgameMoveNote | null {
  const { fenBefore, uci, goal, color, isGood } = input
  const move = describeMove(fenBefore, uci)
  if (!move) return null
  const enemy = opposite(color)

  if (!isGood) {
    const hangingBefore = new Set(hangingPieces(fenBefore, color))
    const hangingAfter = hangingPieces(move.fenAfter, color)
    const hungSquare = hangingAfter.includes(move.to)
      ? move.to
      : hangingAfter.find((sq) => !hangingBefore.has(sq))
    if (hungSquare) {
      const cell = new Chess(move.fenAfter).get(hungSquare as Square)
      if (cell) {
        return { kind: 'hung-piece', piece: cell.type, square: hungSquare }
      }
    }

    if (goal !== 'draw') {
      try {
        const afterChess = new Chess(move.fenAfter)
        if (!afterChess.inCheck() && !afterChess.isCheckmate() && afterChess.moves().length <= 1) {
          return { kind: 'stalemate-risk' }
        }
      } catch {
        // ignore invalid fen
      }
    }

    for (const pawn of listPassedPawns(fenBefore, enemy)) {
      if (
        isKingInPawnSquare(fenBefore, color, pawn.square) &&
        !isKingInPawnSquare(move.fenAfter, color, pawn.square)
      ) {
        return { kind: 'left-pawn-square', targetSquare: pawn.square }
      }
    }

    try {
      const beforeChess = new Chess(fenBefore)
      if (
        onlyKingsAndPawns(beforeChess) &&
        !hasDirectOpposition(move.fenAfter) &&
        userCouldTakeOpposition(fenBefore) &&
        opponentCanTakeOpposition(move.fenAfter)
      ) {
        return { kind: 'lost-opposition' }
      }
    } catch {
      // ignore
    }

    const blockedPawn = blockedOwnPassedPawn(
      fenBefore,
      move.to,
      move.piece,
      move.captured !== null,
      color,
    )
    if (blockedPawn) {
      return {
        kind: 'blocked-passed-pawn',
        piece: move.piece,
        square: move.to,
        targetSquare: blockedPawn,
      }
    }

    return null
  }

  if (
    tookDirectOpposition(fenBefore, move.fenAfter, move.piece, move.check, move.captured !== null)
  ) {
    return { kind: 'took-opposition', piece: move.piece, square: move.to }
  }

  const enteredPawn = enteredEnemyPawnSquare(fenBefore, move.fenAfter, color, move.piece)
  if (enteredPawn) {
    return { kind: 'entered-pawn-square', piece: 'k', square: move.to, targetSquare: enteredPawn }
  }

  if (move.piece === 'p' && (move.promotion || isPassedPawn(move.fenAfter, move.to))) {
    return { kind: 'pushed-passed-pawn', piece: 'p', square: move.to }
  }

  if (
    (move.piece === 'r' || move.piece === 'q') &&
    !move.check &&
    rookCutOffBox(move.fenAfter, enemy) < rookCutOffBox(fenBefore, enemy) &&
    !hangingPieces(move.fenAfter, color).includes(move.to)
  ) {
    return { kind: 'cut-off-king', piece: move.piece, square: move.to }
  }

  if (move.piece === 'k' && isKingActivation(fenBefore, move.from, move.to, color)) {
    return { kind: 'activated-king', piece: 'k', square: move.to }
  }

  return null
}
