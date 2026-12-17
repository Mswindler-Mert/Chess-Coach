import { Chess, type PieceSymbol, type Square } from 'chess.js'
import type { Color } from '../games/model'
import { sideToMove } from './analyzeGame'
import { buildLineSteps, type LineStep, type MoveDetails } from './explainMove'
import { staticExchange } from './hanging'
import { materialBalance } from './motifs'

/** Plies of each line that are compared. */
export const COMPARE_PLIES = 8

const PIECE_VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

export interface SquarePieceRef {
  piece: PieceSymbol
  square: string
}

export interface LineSummary {
  steps: LineStep[]
  /** Material balance for the user (pawn units) before the line starts. */
  startBalance: number
  /** Material balance for the user after each step. */
  balances: number[]
  /** Balance after an even number of plies (so a pending recapture is counted). */
  endBalance: number
  /** Position the end balance and structure are measured in. */
  endFen: string
}

export interface DoubleAttack {
  /** Index of the attacking move in the line's steps. */
  index: number
  move: MoveDetails
  /** The user's units the move attacks and can win (the king when it gives check). */
  targets: SquarePieceRef[]
}

export interface StructureDamage {
  /** Files where the user has doubled pawns after the played line but not after the best one. */
  doubledFiles: string[]
  /** More pawns in front of the user's castled king are gone or pushed. */
  kingShieldOpened: boolean
}

export interface LineComparison {
  best: LineSummary
  played: LineSummary
  /** A piece type both sides lose in the opening plies of both lines (e.g. queens are traded). */
  sharedTrade: PieceSymbol | null
  /** The best move captures, but the opponent takes back similar value in the same line. */
  bestCaptureRecouped: { captured: SquarePieceRef; recapture: MoveDetails } | null
  /** `best.endBalance - played.endBalance` (pawn units, > 0 = best keeps more material). */
  materialGap: number
  /** First opponent capture in the played line that leaves the user below the best line. */
  playedLoss: { index: number; move: MoveDetails; piece: SquarePieceRef } | null
  /** First opponent move in the played line that attacks two or more weak targets at once. */
  playedDoubleAttack: DoubleAttack | null
  structure: StructureDamage
}

export interface CompareInput {
  /** Puzzle position; the user is to move. */
  fen: string
  color: Color
  /** Engine line starting with the best move. */
  bestLine: readonly string[]
  /** The move to compare (game move or the user's attempt) followed by the opponent's best line. */
  playedLine: readonly string[]
}

function letterOf(color: Color): 'w' | 'b' {
  return color === 'white' ? 'w' : 'b'
}

function balanceFor(fen: string, color: Color): number {
  return materialBalance(fen) * (color === 'white' ? 1 : -1)
}

export function summarizeLine(fen: string, ucis: readonly string[], color: Color): LineSummary {
  const steps = buildLineSteps(fen, ucis, COMPARE_PLIES)
  const startBalance = balanceFor(fen, color)
  const balances = steps.map((s) => balanceFor(s.fenAfter, color))
  // Measure after an even number of plies so that "I take, you take back" settles,
  // unless the line ends in mate.
  let count = steps.length
  if (count > 1 && count % 2 === 1 && !steps[count - 1]?.move.checkmate) count--
  const endFen = count > 0 ? steps[count - 1]!.fenAfter : fen
  return {
    steps,
    startBalance,
    balances,
    endBalance: count > 0 ? balances[count - 1]! : startBalance,
    endFen,
  }
}

/** Piece types captured from each side in the first `plies` steps. */
function capturedBy(line: LineSummary, color: Color, plies: number) {
  const mine = new Set<PieceSymbol>()
  const theirs = new Set<PieceSymbol>()
  for (const step of line.steps.slice(0, plies)) {
    if (!step.move.captured) continue
    if (sideToMove(step.fenBefore) === color) theirs.add(step.move.captured)
    else mine.add(step.move.captured)
  }
  return { mine, theirs }
}

function findSharedTrade(best: LineSummary, played: LineSummary, color: Color): PieceSymbol | null {
  const a = capturedBy(best, color, 4)
  const b = capturedBy(played, color, 4)
  for (const piece of ['q', 'r', 'b', 'n'] as const) {
    if (a.mine.has(piece) && a.theirs.has(piece) && b.mine.has(piece) && b.theirs.has(piece)) {
      return piece
    }
  }
  return null
}

function findRecoup(best: LineSummary, color: Color): LineComparison['bestCaptureRecouped'] {
  const first = best.steps[0]
  if (!first?.move.captured) return null
  const gained = PIECE_VALUES[first.move.captured]
  for (const step of best.steps.slice(1, 4)) {
    if (!step.move.captured || sideToMove(step.fenBefore) === color) continue
    if (PIECE_VALUES[step.move.captured] >= gained - 1) {
      return {
        captured: { piece: first.move.captured, square: first.move.to },
        recapture: step.move,
      }
    }
  }
  return null
}

function findPlayedLoss(
  played: LineSummary,
  bestEnd: number,
  color: Color,
): LineComparison['playedLoss'] {
  for (let i = 1; i < played.steps.length; i++) {
    const step = played.steps[i]!
    if (!step.move.captured || sideToMove(step.fenBefore) === color) continue
    // The capture must leave the user behind the best line for good (not answered right away).
    const settled = played.balances[i + 1] ?? played.balances[i]!
    if (settled <= bestEnd - 1 && played.endBalance <= bestEnd - 1) {
      return {
        index: i,
        move: step.move,
        piece: { piece: step.move.captured, square: step.move.to },
      }
    }
  }
  return null
}

/** The user's units that `attackerSquare` attacks and could win (or the king, if in check). */
export function weakTargets(fen: string, attackerSquare: string, color: Color): SquarePieceRef[] {
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return []
  }
  const enemy: Color = color === 'white' ? 'black' : 'white'
  const mine = letterOf(color)
  const targets: SquarePieceRef[] = []
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== mine) continue
      if (!chess.attackers(cell.square, letterOf(enemy)).includes(attackerSquare as Square))
        continue
      if (cell.type === 'k') {
        targets.push({ piece: 'k', square: cell.square })
      } else if (staticExchange(fen, cell.square, enemy) > 0) {
        targets.push({ piece: cell.type, square: cell.square })
      }
    }
  }
  return targets.sort((a, b) => valueForSort(b.piece) - valueForSort(a.piece))
}

function valueForSort(piece: PieceSymbol): number {
  return piece === 'k' ? 100 : PIECE_VALUES[piece]
}

function findDoubleAttack(played: LineSummary, color: Color): DoubleAttack | null {
  for (let i = 1; i < played.steps.length; i++) {
    const step = played.steps[i]!
    if (sideToMove(step.fenBefore) === color) continue
    const targets = weakTargets(step.fenAfter, step.move.to, color)
    if (targets.length >= 2) return { index: i, move: step.move, targets }
  }
  return null
}

function pawnFiles(fen: string, color: Color): Map<string, number> {
  const files = new Map<string, number>()
  try {
    const mine = letterOf(color)
    for (const row of new Chess(fen).board()) {
      for (const cell of row) {
        if (cell && cell.color === mine && cell.type === 'p') {
          const file = cell.square[0]!
          files.set(file, (files.get(file) ?? 0) + 1)
        }
      }
    }
  } catch {
    // Unreadable position: no structure facts.
  }
  return files
}

/** Pawns on the two ranks in front of a king that sits on the wing of its back rank. */
export function kingShield(fen: string, color: Color): number | null {
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return null
  }
  const mine = letterOf(color)
  const backRank = color === 'white' ? 1 : 8
  const dir = color === 'white' ? 1 : -1
  let kingSquare: string | null = null
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === mine && cell.type === 'k') kingSquare = cell.square
    }
  }
  if (!kingSquare || Number(kingSquare[1]) !== backRank) return null
  const fileIndex = kingSquare.charCodeAt(0) - 97
  // Only a king tucked away on a wing has a pawn shield worth talking about.
  if (fileIndex >= 3 && fileIndex <= 4) return null
  // Count covered files, so a shield pawn that captured sideways (g2xf3) leaves a hole on g.
  let count = 0
  for (let f = fileIndex - 1; f <= fileIndex + 1; f++) {
    if (f < 0 || f > 7) continue
    const covered = [1, 2].some((step) => {
      const cell = chess.get(`${String.fromCharCode(97 + f)}${backRank + dir * step}` as Square)
      return cell?.color === mine && cell.type === 'p'
    })
    if (covered) count++
  }
  return count
}

function compareStructure(best: LineSummary, played: LineSummary, color: Color): StructureDamage {
  const bestFiles = pawnFiles(best.endFen, color)
  const playedFiles = pawnFiles(played.endFen, color)
  const doubledFiles = [...playedFiles.entries()]
    .filter(([file, n]) => n >= 2 && (bestFiles.get(file) ?? 0) < 2)
    .map(([file]) => file)
    .sort()
  const bestShield = kingShield(best.endFen, color)
  const playedShield = kingShield(played.endFen, color)
  const kingShieldOpened = bestShield !== null && playedShield !== null && playedShield < bestShield
  return { doubledFiles, kingShieldOpened }
}

/**
 * Compares the engine's best line with another line from the same position, so the coach can say
 * concretely what differs: who wins back what, which trade both lines share, which opponent move
 * starts the trouble, and what the structure looks like at the end.
 */
export function compareLines(input: CompareInput): LineComparison | null {
  if (input.bestLine.length === 0 || input.playedLine.length === 0) return null
  const best = summarizeLine(input.fen, input.bestLine, input.color)
  const played = summarizeLine(input.fen, input.playedLine, input.color)
  if (best.steps.length === 0 || played.steps.length === 0) return null
  return {
    best,
    played,
    sharedTrade: findSharedTrade(best, played, input.color),
    bestCaptureRecouped: findRecoup(best, input.color),
    materialGap: best.endBalance - played.endBalance,
    playedLoss: findPlayedLoss(played, best.endBalance, input.color),
    playedDoubleAttack: findDoubleAttack(played, input.color),
    structure: compareStructure(best, played, input.color),
  }
}
