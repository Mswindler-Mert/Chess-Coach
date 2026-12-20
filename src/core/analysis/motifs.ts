import { Chess, type Square } from 'chess.js'
import type { Game } from '../games/model'
import { fenAt, type Replay } from '../games/replay'
import { parseTimeControl } from '../games/timeControl'
import { moveTactics, overloadedPieces, type MoveTactics } from './tactics'
import type { GameAnalysis, MoveAnalysis, PositionEval } from './types'

/**
 * Why a move went wrong, in priority order (the first one is the "main" motif).
 * UI labels live in i18n (`motif.*`); CLAUDE.md calls them asili-tas, bedava-tasi-almadi, …
 */
export const MOTIFS = [
  'hanging-piece',
  'allowed-fork',
  'allowed-pin',
  'allowed-skewer',
  'discovered-attack',
  'overloaded-piece',
  'missed-free-piece',
  'missed-fork',
  'missed-pin',
  'missed-skewer',
  'missed-mate',
  'walked-into-mate',
  'blew-winning-position',
  'time-pressure',
] as const
export type Motif = (typeof MOTIFS)[number]

const MOTIF_ORDER = new Map<Motif, number>(MOTIFS.map((m, i) => [m, i]))

export function isMotif(value: unknown): value is Motif {
  return typeof value === 'string' && (MOTIFS as readonly string[]).includes(value)
}

/** Material (P=1, N=B=3, R=5, Q=9) a line must win or lose to count as a piece. */
export const MATERIAL_SWING = 2
/** Plies of the engine line inspected for material changes. */
export const LINE_PLIES = 4
export const WINNING = 80
export const NOT_WINNING = 50
/** Time pressure: less than this share of the base time left on the clock. */
export const LOW_TIME_SHARE = 0.1

const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 }

/** White's material minus Black's, from the FEN board. */
export function materialBalance(fen: string): number {
  let balance = 0
  const end = fen.indexOf(' ')
  const boardPart = end === -1 ? fen : fen.slice(0, end)
  for (let i = 0; i < boardPart.length; i++) {
    const ch = boardPart[i]!
    const value = VALUES[ch.toLowerCase()]
    if (value) balance += ch === ch.toUpperCase() ? value : -value
  }
  return balance
}

function boardMaterialBalance(chess: Chess): number {
  let balance = 0
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell) continue
      const value = VALUES[cell.type]
      if (value) balance += cell.color === 'w' ? value : -value
    }
  }
  return balance
}

function isGuaranteedQuietLine(fen: string, pv: readonly string[], plies: number): boolean {
  for (let i = 0; i < plies; i++) {
    const uci = pv[i]!
    if (uci.length !== 4) return false
    const from = uci.slice(0, 2)
    const to = uci.slice(2, 4)
    const toRank = to[1]
    if (toRank === '1' || toRank === '8') return false
    if (from[0] !== to[0] && (toRank === '3' || toRank === '6')) return false
    if ((from === 'e1' || from === 'e8') && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
      return false
    }
    if (pieceAtFen(fen, to) !== null) return false
    for (let j = 0; j < i; j++) {
      if (pv[j]!.slice(2, 4) === to) return false
    }
  }
  return true
}

/**
 * Material change for `color` along the first plies of `pv` from `fen`. Measured after an even
 * number of plies (so a recapture is counted), or after one ply if the line is that short.
 */
export function lineMaterialChange(
  fen: string,
  pv: readonly string[],
  color: 'white' | 'black',
  maxPlies = LINE_PLIES,
): number {
  let plies = Math.min(maxPlies, pv.length)
  if (plies > 1 && plies % 2 === 1) plies--
  if (plies <= 0 || isGuaranteedQuietLine(fen, pv, plies)) return 0
  const chess = new Chess(fen)
  const sign = color === 'white' ? 1 : -1
  const start = boardMaterialBalance(chess) * sign
  for (let i = 0; i < plies; i++) {
    const uci = pv[i]!
    try {
      chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
      })
    } catch {
      break
    }
  }
  return boardMaterialBalance(chess) * sign - start
}

/** Fast FEN board lookup for `square` (returns the FEN piece char, or null if empty/invalid). */
function pieceAtFen(fen: string, square: string): string | null {
  if (square.length !== 2) return null
  const targetFile = square.charCodeAt(0) - 97
  const targetRank = 8 - Number(square[1])
  if (targetFile < 0 || targetFile > 7 || targetRank < 0 || targetRank > 7) return null
  let rank = 0
  let file = 0
  for (let i = 0; i < fen.length; i++) {
    const ch = fen[i]!
    if (ch === ' ') break
    if (ch === '/') {
      if (rank === targetRank) return null
      rank++
      file = 0
      continue
    }
    if (rank !== targetRank) continue
    if (ch >= '1' && ch <= '8') {
      file += ch.charCodeAt(0) - 48
      if (file > targetFile) return null
    } else {
      if (file === targetFile) return ch
      file++
    }
  }
  return null
}

function isCapture(fen: string, uci: string): boolean {
  const to = uci.slice(2, 4)
  const epSquare = fen.split(' ')[3]
  if (!pieceAtFen(fen, to) && to !== epSquare) return false
  try {
    const move = new Chess(fen).move({
      from: uci.slice(0, 2),
      to,
      promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
    })
    return move.isCapture() || move.isEnPassant()
  } catch {
    return false
  }
}

const isError = (move: MoveAnalysis) =>
  move.moveClass === 'inaccuracy' || move.moveClass === 'mistake' || move.moveClass === 'blunder'

export interface MotifContext {
  move: MoveAnalysis
  before: PositionEval
  after: PositionEval
  fenBefore: string
  fenAfter: string
  /** Mover's clock after the move (s), or null. */
  clock: number | null
  /** Base time of the game (s); null for daily games or unknown controls. */
  baseSeconds: number | null
}

function pushTactics(
  motifs: Motif[],
  tactics: MoveTactics,
  names: Record<'fork' | 'pin' | 'skewer', Motif>,
): void {
  for (const kind of ['fork', 'pin', 'skewer'] as const) {
    if (tactics[kind] && !motifs.includes(names[kind])) motifs.push(names[kind])
  }
}

function addMotif(motifs: Motif[], motif: Motif): void {
  if (!motifs.includes(motif)) motifs.push(motif)
}

function exploitsOverload(fen: string, uci: string, defenderColor: 'w' | 'b'): boolean {
  const overloaded = overloadedPieces(fen, defenderColor)
  if (overloaded.length === 0) return false
  const to = uci.slice(2, 4)
  if (overloaded.some((o) => o.square === to || o.duties.includes(to))) return true
  try {
    const chess = new Chess(fen)
    const move = chess.move({
      from: uci.slice(0, 2),
      to,
      promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
    })
    const attacker = move.color
    return overloaded.some((o) => chess.attackers(o.square as Square, attacker).includes(move.to))
  } catch {
    return false
  }
}

/** Motifs of one move, in priority order. Only inaccuracies and worse get motifs. */
export function motifsForMove(ctx: MotifContext): Motif[] {
  const { move, before, after, fenBefore, fenAfter, clock, baseSeconds } = ctx
  if (!isError(move)) return []
  const motifs: Motif[] = []
  const moverSide = move.color === 'white' ? 'w' : 'b'
  const enemySide = moverSide === 'w' ? 'b' : 'w'

  const enemyWinsMaterial = lineMaterialChange(fenAfter, after.pv, move.color) <= -MATERIAL_SWING
  const enemyMates = after.score.type === 'mate' && after.score.value > 0

  // After the move, the opponent's best line wins material…
  if (enemyWinsMaterial) {
    addMotif(motifs, 'hanging-piece')
    // …starting with a fork, pin, skewer, or overload exploitation.
    if (after.pv[0]) {
      const tactics = moveTactics(fenAfter, after.pv[0])
      pushTactics(motifs, tactics, {
        fork: 'allowed-fork',
        pin: 'allowed-pin',
        skewer: 'allowed-skewer',
      })
      if (tactics.discoveredAttack) addMotif(motifs, 'discovered-attack')
      if (exploitsOverload(fenAfter, after.pv[0], moverSide)) {
        addMotif(motifs, 'overloaded-piece')
      }
    }
  } else if (enemyMates && after.pv[0] && moveTactics(fenAfter, after.pv[0]).discoveredAttack) {
    addMotif(motifs, 'discovered-attack')
  }

  const bestWinsMaterial =
    before.bestMove !== null &&
    before.bestMove !== move.uci &&
    lineMaterialChange(fenBefore, before.pv, move.color) >= MATERIAL_SWING
  const bestMates =
    before.bestMove !== null &&
    before.bestMove !== move.uci &&
    before.score.type === 'mate' &&
    before.score.value > 0

  // The best move captured something that stays won, and a different move was played.
  if (bestWinsMaterial && before.bestMove && isCapture(fenBefore, before.bestMove)) {
    addMotif(motifs, 'missed-free-piece')
  }
  // The best move was a fork, pin, skewer, discovered attack, or overload exploit.
  if (bestWinsMaterial && before.bestMove) {
    const tactics = moveTactics(fenBefore, before.bestMove)
    pushTactics(motifs, tactics, {
      fork: 'missed-fork',
      pin: 'missed-pin',
      skewer: 'missed-skewer',
    })
    if (tactics.discoveredAttack) addMotif(motifs, 'discovered-attack')
    if (exploitsOverload(fenBefore, before.bestMove, enemySide)) {
      addMotif(motifs, 'overloaded-piece')
    }
  } else if (
    bestMates &&
    before.bestMove &&
    moveTactics(fenBefore, before.bestMove).discoveredAttack
  ) {
    addMotif(motifs, 'discovered-attack')
  }

  // Scores are for the side to move: `before` is the mover's, `after` the opponent's.
  const hadMate = before.score.type === 'mate' && before.score.value > 0
  const stillMates = after.score.type === 'mate' && after.score.value <= 0
  if (hadMate && !stillMates) addMotif(motifs, 'missed-mate')
  const wasGettingMated = before.score.type === 'mate' && before.score.value < 0
  if (!wasGettingMated && enemyMates) {
    addMotif(motifs, 'walked-into-mate')
  }
  if (move.winBefore >= WINNING && move.winAfter <= NOT_WINNING) {
    addMotif(motifs, 'blew-winning-position')
  }
  if (clock !== null && baseSeconds && clock < baseSeconds * LOW_TIME_SHARE) {
    addMotif(motifs, 'time-pressure')
  }
  return motifs.sort((a, b) => (MOTIF_ORDER.get(a) ?? 0) - (MOTIF_ORDER.get(b) ?? 0))
}

/** Motifs for every move of an analysed game (index = ply − 1). */
export function tagGame(game: Game, replay: Replay, analysis: GameAnalysis): Motif[][] {
  if (analysis.moves.length !== replay.moves.length) return analysis.moves.map(() => [])
  const tc = parseTimeControl(game.timeControl)
  // Daily clocks are per-move deadlines, not game clocks: no time pressure there.
  const baseSeconds = tc?.kind === 'live' && game.timeClass !== 'daily' ? tc.baseSeconds : null
  return analysis.moves.map((move, index) => {
    const before = analysis.positions[index]
    const after = analysis.positions[index + 1]
    if (!before || !after) return []
    return motifsForMove({
      move,
      before,
      after,
      fenBefore: fenAt(replay, index),
      fenAfter: fenAt(replay, index + 1),
      clock: replay.moves[index]?.clockSeconds ?? null,
      baseSeconds,
    })
  })
}
