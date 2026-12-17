import { Chess, type PieceSymbol, type Square } from 'chess.js'
import type { Color } from '../games/model'
import { sideToMove } from './analyzeGame'
import { buildLineSteps, describeMove, type LineStep, type MoveDetails } from './explainMove'
import { compareLines, type LineComparison } from './lineCompare'
import { cheapestCapturer, hangingPieces, staticExchange, type ThreatCapture } from './hanging'
import { materialBalance, type Motif } from './motifs'
import {
  discoveredAttacks,
  forkTargets,
  lineTactics,
  moveTactics,
  overloadedPieces,
} from './tactics'

const PIECE_VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }
const CENTRAL_SQUARES = new Set(['c4', 'c5', 'd4', 'd5', 'e4', 'e5'])

export interface SquarePiece {
  piece: PieceSymbol
  square: string
}

export type PvTactic =
  | { kind: 'fork'; targets: SquarePiece[] }
  | { kind: 'pin'; front: SquarePiece; back: SquarePiece }
  | { kind: 'skewer'; front: SquarePiece; back: SquarePiece }
  | { kind: 'discovered-attack'; doubleCheck: boolean; target: SquarePiece | null }

export interface PvOutcome {
  /** Net material swing for `perspective` across 2-4 plies (positive = wins material, negative = loses). */
  netMaterialDelta: number
  /** Highest-value piece of `perspective` captured when `netMaterialDelta < 0`. */
  lostPiece: SquarePiece | null
  /** Highest-value enemy piece captured when `netMaterialDelta > 0`. */
  wonPiece: SquarePiece | null
  /** Piece of `perspective` forced to flee an attack along the PV. */
  fleeingPiece: { piece: PieceSymbol; from: string; to: string } | null
  /** Enemy piece forced to flee after the first move (in `bestPv`). */
  chasedPiece: { piece: PieceSymbol; from: string; to: string } | null
  /** Concrete tactic found in the PV (with exact piece types and squares). */
  tactic: PvTactic | null
  /** Enemy piece square/type attacked on ply 1 when no immediate capture happened. */
  attackedTarget: SquarePiece | null
  /** Whether the line ends in checkmate within the inspected plies. */
  deliversMate: boolean
}

export type BestReason =
  | { kind: 'checkmate' }
  | { kind: 'forced-mate' }
  | { kind: 'free-capture'; gain: number }
  | {
      /** Captures, the opponent takes something of similar value back, the user recaptures. */
      kind: 'trade-capture'
      captured: SquarePiece
      recapture: MoveDetails
      followUp: MoveDetails | null
      /** User's material balance before the move and once the line settles. */
      startBalance: number
      endBalance: number
    }
  | { kind: 'tactical-capture'; followUp: MoveDetails | null }
  | { kind: 'fork'; targetCount: number }
  | { kind: 'pin' }
  | { kind: 'skewer' }
  | { kind: 'discovered-attack'; doubleCheck: boolean }
  | { kind: 'overloaded-piece' }
  | { kind: 'saves-piece'; piece: PieceSymbol; from: string }
  | { kind: 'defends-piece'; target: SquarePiece; fromSquare: string }
  | {
      kind: 'blocks-threat'
      targetSquare: string
      fromSquare: string
      preventsKind: 'mate' | 'fork' | 'pin' | 'skewer' | 'attack'
      threatMove: MoveDetails | null
    }
  | { kind: 'captures-attacker'; captured: PieceSymbol; square: string }
  | {
      kind: 'wins-material'
      gain: number
      target: SquarePiece | null
      followUp: MoveDetails | null
    }
  | { kind: 'attacks-piece'; target: SquarePiece; chasedTo: string | null }
  | { kind: 'castle' }
  | { kind: 'capture' }
  | { kind: 'gives-check' }
  | { kind: 'develops' }
  | { kind: 'active-rook'; file: string }
  | { kind: 'central-control'; square: string }
  | { kind: 'position'; followUp: MoveDetails | null }

export type PlayedReason =
  | { kind: 'walked-into-mate' }
  | { kind: 'hanging-piece'; threat: ThreatCapture | null }
  | { kind: 'allowed-fork' }
  | { kind: 'allowed-pin' }
  | { kind: 'allowed-skewer' }
  | { kind: 'allowed-discovered-attack' }
  | { kind: 'overloaded-piece' }
  | { kind: 'missed-free-piece'; targetSquare: string; targetPiece: PieceSymbol }
  | { kind: 'missed-tactic' }
  | { kind: 'missed-mate' }
  | { kind: 'blew-winning' }
  | { kind: 'time-pressure' }
  | { kind: 'general' }

export type CoachTipKey =
  Motif | 'saves-piece' | 'defends-piece' | 'blocks-threat' | 'pawn-loss' | 'general'

export interface MistakeCoaching {
  best: {
    move: MoveDetails
    reason: BestReason
    /** Step-by-step continuation starting with the best move itself (for tactical follow-ups). */
    solutionSteps: LineStep[]
    pvOutcome: PvOutcome | null
  }
  played: {
    move: MoveDetails
    reason: PlayedReason
    enemyReply: MoveDetails | null
    refutationSteps: LineStep[]
    pvOutcome: PvOutcome | null
  }
  tip: CoachTipKey
  hintSquare: string
  /** Best line vs the game move's line, step by step (null when a line is missing). */
  comparison: LineComparison | null
}

export interface MistakeExplainInput {
  /** Position before the mistake (the user is to move). */
  fen: string
  color: Color
  playedUci: string
  bestUci: string
  /** Engine PV from `fen` starting with `bestUci` (shows tactical follow-up). */
  bestPv?: readonly string[]
  /** Engine PV from the position after `playedUci` (opponent's refutation). */
  afterPlayedPv: readonly string[]
  motifs: readonly Motif[]
}

/**
 * Produces concrete coaching data for a mistake by inspecting the 2–4 ply engine continuations:
 * what material drops or flees, what fork/pin/skewer occurs, and exactly how the best move stops it.
 */
export function explainMistake(input: MistakeExplainInput): MistakeCoaching | null {
  const bestMove = describeMove(input.fen, input.bestUci)
  const playedMove = describeMove(input.fen, input.playedUci)
  if (!bestMove || !playedMove) return null

  const enemy: Color = input.color === 'white' ? 'black' : 'white'
  const motifs = input.motifs
  const solutionSteps = buildLineSteps(
    input.fen,
    input.bestPv && input.bestPv.length > 0 ? input.bestPv : [input.bestUci],
    6,
  )
  const refutationSteps = buildLineSteps(playedMove.fenAfter, input.afterPlayedPv, 4)
  const enemyReply = refutationSteps[0]?.move ?? null

  const bestPvOutcome = inspectPvOutcome(input.fen, solutionSteps, input.color)
  const afterPvOutcome = inspectPvOutcome(playedMove.fenAfter, refutationSteps, input.color)
  const comparison = compareLines({
    fen: input.fen,
    color: input.color,
    bestLine: input.bestPv && input.bestPv.length > 0 ? input.bestPv : [input.bestUci],
    playedLine: [input.playedUci, ...input.afterPlayedPv],
  })

  const bestReason = classifyBestReason(
    input.fen,
    bestMove,
    playedMove,
    input.color,
    enemy,
    motifs,
    solutionSteps,
    refutationSteps,
    bestPvOutcome,
    afterPvOutcome,
    comparison,
  )
  const playedReason = classifyPlayedReason(
    input.fen,
    playedMove,
    bestMove,
    input.color,
    motifs,
    input.afterPlayedPv,
    comparison,
  )

  const tip = chooseCoachTip(motifs, bestReason, afterPvOutcome)

  return {
    best: { move: bestMove, reason: bestReason, solutionSteps, pvOutcome: bestPvOutcome },
    played: {
      move: playedMove,
      reason: playedReason,
      enemyReply,
      refutationSteps,
      pvOutcome: afterPvOutcome,
    },
    tip,
    hintSquare: bestMove.from,
    comparison,
  }
}

function chooseCoachTip(
  motifs: readonly Motif[],
  bestReason: BestReason,
  afterOutcome: PvOutcome | null,
): CoachTipKey {
  if (motifs[0]) return motifs[0]
  if (bestReason.kind === 'saves-piece') return 'saves-piece'
  if (bestReason.kind === 'defends-piece') return 'defends-piece'
  if (bestReason.kind === 'blocks-threat') return 'blocks-threat'
  if (
    afterOutcome &&
    afterOutcome.netMaterialDelta <= -1 &&
    afterOutcome.lostPiece?.piece === 'p'
  ) {
    return 'pawn-loss'
  }
  return 'general'
}

function pieceAt(fen: string, square: string): SquarePiece | null {
  try {
    const cell = new Chess(fen).get(square as Square)
    return cell ? { piece: cell.type, square } : null
  } catch {
    return null
  }
}

function tacticAtStep(step: LineStep): PvTactic | null {
  const forks = forkTargets(step.fenAfter, step.move.to)
  if (forks.length >= 2) {
    const targets = forks
      .map((sq) => pieceAt(step.fenAfter, sq))
      .filter((t): t is SquarePiece => t !== null)
      .sort((a, b) => PIECE_VALUES[b.piece] - PIECE_VALUES[a.piece])
      .slice(0, 3)
    if (targets.length >= 2) return { kind: 'fork', targets }
  }

  const discovered = discoveredAttacks(step.fenBefore, step.move.uci)
  if (discovered[0]) {
    return {
      kind: 'discovered-attack',
      doubleCheck: discovered[0].doubleCheck,
      target: pieceAt(step.fenAfter, discovered[0].target),
    }
  }

  const lines = lineTactics(step.fenAfter, step.move.to)
  const firstLine = lines[0]
  if (firstLine) {
    const front = pieceAt(step.fenAfter, firstLine.front)
    const back = pieceAt(step.fenAfter, firstLine.back)
    if (front && back) {
      return { kind: firstLine.kind, front, back }
    }
  }

  return null
}

function highestAttackedEnemyTarget(
  fenAfter: string,
  attackerSquare: string,
  defenderColor: 'w' | 'b',
): SquarePiece | null {
  try {
    const chess = new Chess(fenAfter)
    const attackerColor = defenderColor === 'w' ? 'b' : 'w'
    let best: SquarePiece | null = null
    for (const row of chess.board()) {
      for (const cell of row) {
        if (!cell || cell.color !== defenderColor || cell.type === 'k' || cell.type === 'p') {
          continue
        }
        if (!chess.attackers(cell.square, attackerColor).includes(attackerSquare as Square)) {
          continue
        }
        if (!best || PIECE_VALUES[cell.type] > PIECE_VALUES[best.piece]) {
          best = { piece: cell.type, square: cell.square }
        }
      }
    }
    return best
  } catch {
    return null
  }
}

/**
 * Inspects up to 4 plies of a PV line from `perspective`'s point of view to extract concrete
 * material changes, pieces falling or forced to flee, and tactical targets.
 */
export function inspectPvOutcome(
  startFen: string,
  steps: readonly LineStep[],
  perspective: Color,
): PvOutcome | null {
  const inspected = steps.slice(0, 4)
  if (inspected.length === 0) return null

  const enemy: Color = perspective === 'white' ? 'black' : 'white'
  const perspectiveLetter = perspective === 'white' ? 'w' : 'b'
  const enemyLetter = enemy === 'white' ? 'w' : 'b'
  const sign = perspective === 'white' ? 1 : -1

  // Use an even ply count so immediate recaptures settle (unless 1-ply or checkmate on ply 3).
  let evalCount = inspected.length
  if (evalCount > 1 && evalCount % 2 === 1 && !inspected[evalCount - 1]?.move.checkmate) {
    evalCount--
  }
  const evalSteps = inspected.slice(0, evalCount)
  const endFen = evalSteps[evalSteps.length - 1]?.fenAfter ?? startFen
  const netMaterialDelta = materialBalance(endFen) * sign - materialBalance(startFen) * sign

  const lostCaptures: SquarePiece[] = []
  const wonCaptures: SquarePiece[] = []
  for (const s of evalSteps) {
    if (!s.move.captured) continue
    const mover = sideToMove(s.fenBefore)
    if (mover === perspective) {
      wonCaptures.push({ piece: s.move.captured, square: s.move.to })
    } else {
      lostCaptures.push({ piece: s.move.captured, square: s.move.to })
    }
  }

  const lostPiece =
    netMaterialDelta < 0 && lostCaptures.length > 0
      ? lostCaptures.reduce((a, b) => (PIECE_VALUES[b.piece] > PIECE_VALUES[a.piece] ? b : a))
      : null
  const wonPiece =
    netMaterialDelta > 0 && wonCaptures.length > 0
      ? wonCaptures.reduce((a, b) => (PIECE_VALUES[b.piece] > PIECE_VALUES[a.piece] ? b : a))
      : null

  let fleeingPiece: PvOutcome['fleeingPiece'] = null
  let chasedPiece: PvOutcome['chasedPiece'] = null

  for (let i = 1; i < inspected.length; i++) {
    const s = inspected[i]!
    const prev = inspected[i - 1]!
    if (s.move.captured || s.move.castling || s.move.piece === 'k') continue
    const mover = sideToMove(s.fenBefore)
    const attacker = mover === 'white' ? 'black' : 'white'
    const attackerLetter = attacker === 'white' ? 'w' : 'b'
    let threatened = staticExchange(s.fenBefore, s.move.from, attacker) > 0
    if (!threatened) {
      try {
        threatened = new Chess(s.fenBefore)
          .attackers(s.move.from as Square, attackerLetter)
          .includes(prev.move.to as Square)
      } catch {
        threatened = false
      }
    }
    if (!threatened) continue

    if (mover === perspective && !fleeingPiece) {
      fleeingPiece = { piece: s.move.piece, from: s.move.from, to: s.move.to }
    } else if (mover === enemy && i === 1 && !chasedPiece) {
      chasedPiece = { piece: s.move.piece, from: s.move.from, to: s.move.to }
    }
  }

  const step0 = inspected[0]!
  let tactic = tacticAtStep(step0)
  if (!tactic && inspected[2]) {
    const step0Mover = sideToMove(step0.fenBefore)
    if (sideToMove(inspected[2].fenBefore) === step0Mover) {
      tactic = tacticAtStep(inspected[2])
    }
  }

  const step0Mover = sideToMove(step0.fenBefore)
  const attackedTarget =
    step0Mover === perspective
      ? highestAttackedEnemyTarget(step0.fenAfter, step0.move.to, enemyLetter)
      : highestAttackedEnemyTarget(step0.fenAfter, step0.move.to, perspectiveLetter)

  const deliversMate = inspected.some(
    (s) => s.move.checkmate && sideToMove(s.fenBefore) === step0Mover,
  )

  return {
    netMaterialDelta,
    lostPiece,
    wonPiece,
    fleeingPiece,
    chasedPiece,
    tactic,
    attackedTarget,
    deliversMate,
  }
}

function detectDefendsPiece(
  fenBefore: string,
  best: MoveDetails,
  color: Color,
  enemy: Color,
  afterOutcome: PvOutcome | null,
): SquarePiece | null {
  const friendlyLetter = color === 'white' ? 'w' : 'b'
  let chessBefore: Chess
  let chessAfter: Chess
  try {
    chessBefore = new Chess(fenBefore)
    chessAfter = new Chess(best.fenAfter)
  } catch {
    return null
  }

  const candidates = new Set<string>(hangingPieces(fenBefore, color))
  if (afterOutcome?.lostPiece) {
    candidates.add(afterOutcome.lostPiece.square)
  }
  // Also scan pawns attacked by enemy before `best` (e.g. e4 pawn attacked by Nf6).
  for (const row of chessBefore.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== friendlyLetter || cell.type !== 'p') continue
      if (staticExchange(fenBefore, cell.square, enemy) > 0) candidates.add(cell.square)
    }
  }

  let bestDefended: SquarePiece | null = null
  for (const sq of candidates) {
    if (sq === best.from) continue
    const pieceBefore = chessBefore.get(sq as Square)
    if (!pieceBefore || pieceBefore.color !== friendlyLetter || pieceBefore.type === 'k') continue

    const seeBefore = staticExchange(fenBefore, sq, enemy)
    const seeAfter = staticExchange(best.fenAfter, sq, enemy)
    if (seeBefore <= 0) continue
    if (seeAfter >= seeBefore) continue

    const directlyDefends = chessAfter
      .attackers(sq as Square, friendlyLetter)
      .includes(best.to as Square)
    if (!directlyDefends && seeAfter > 0) continue

    if (!bestDefended || PIECE_VALUES[pieceBefore.type] > PIECE_VALUES[bestDefended.piece]) {
      bestDefended = { piece: pieceBefore.type, square: sq }
    }
  }

  return bestDefended
}

function detectBlocksThreat(
  played: MoveDetails,
  best: MoveDetails,
  color: Color,
  motifs: readonly Motif[],
  refutationSteps: readonly LineStep[],
  afterOutcome: PvOutcome | null,
): Extract<BestReason, { kind: 'blocks-threat' }> | null {
  const threatMove = refutationSteps[0]?.move ?? null
  if (!threatMove) return null
  const friendlyLetter = color === 'white' ? 'w' : 'b'

  const preventsKind: 'mate' | 'fork' | 'pin' | 'skewer' | 'attack' = motifs.includes(
    'walked-into-mate',
  )
    ? 'mate'
    : afterOutcome?.tactic?.kind === 'fork' || motifs.includes('allowed-fork')
      ? 'fork'
      : afterOutcome?.tactic?.kind === 'pin' || motifs.includes('allowed-pin')
        ? 'pin'
        : afterOutcome?.tactic?.kind === 'skewer' || motifs.includes('allowed-skewer')
          ? 'skewer'
          : 'attack'

  if (preventsKind === 'attack' && (!afterOutcome || afterOutcome.netMaterialDelta >= 0)) {
    return null
  }

  const targetSquare = threatMove.to
  try {
    const chessAfterBest = new Chess(best.fenAfter)
    const chessAfterPlayed = new Chess(played.fenAfter)

    // Case 1: Best move occupies or adds control over the enemy's invasion square.
    const occupiesTarget = best.to === targetSquare
    const controlsTargetAfterBest = chessAfterBest
      .attackers(targetSquare as Square, friendlyLetter)
      .includes(best.to as Square)
    const attackersBest = chessAfterBest.attackers(targetSquare as Square, friendlyLetter).length
    const attackersPlayed = chessAfterPlayed.attackers(
      targetSquare as Square,
      friendlyLetter,
    ).length
    if (occupiesTarget || (controlsTargetAfterBest && attackersBest > attackersPlayed)) {
      return {
        kind: 'blocks-threat',
        targetSquare,
        fromSquare: best.to,
        preventsKind,
        threatMove,
      }
    }

    // Case 2: Best move pulled a tactical target (or castled king) out of a fork/pin/skewer/mate.
    const tactic = afterOutcome?.tactic
    const tacticSquares =
      tactic?.kind === 'fork'
        ? tactic.targets.map((t) => t.square)
        : tactic?.kind === 'pin' || tactic?.kind === 'skewer'
          ? [tactic.front.square, tactic.back.square]
          : []
    if (
      tacticSquares.includes(best.from) ||
      (preventsKind === 'mate' && best.piece === 'k') ||
      (chessAfterPlayed.isCheck() && best.piece === 'k')
    ) {
      return {
        kind: 'blocks-threat',
        targetSquare,
        fromSquare: best.to,
        preventsKind,
        threatMove,
      }
    }
  } catch {
    return null
  }

  return null
}

function classifyBestReason(
  fenBefore: string,
  best: MoveDetails,
  played: MoveDetails,
  color: Color,
  enemy: Color,
  motifs: readonly Motif[],
  solutionSteps: readonly LineStep[],
  refutationSteps: readonly LineStep[],
  bestOutcome: PvOutcome | null,
  afterOutcome: PvOutcome | null,
  comparison: LineComparison | null = null,
): BestReason {
  if (best.checkmate) return { kind: 'checkmate' }
  if (motifs.includes('missed-mate')) return { kind: 'forced-mate' }
  if (motifs.includes('missed-fork')) {
    const targets = forkTargets(best.fenAfter, best.to)
    return { kind: 'fork', targetCount: Math.max(2, targets.length) }
  }
  if (motifs.includes('missed-pin')) return { kind: 'pin' }
  if (motifs.includes('missed-skewer')) return { kind: 'skewer' }
  const bestTactics = moveTactics(fenBefore, best.uci)
  if (motifs.includes('discovered-attack') && bestTactics.discoveredAttack) {
    return { kind: 'discovered-attack', doubleCheck: bestTactics.doubleCheck }
  }
  if (motifs.includes('overloaded-piece')) {
    const enemySide = enemy === 'white' ? 'w' : 'b'
    const overloaded = overloadedPieces(fenBefore, enemySide)
    if (overloaded.some((o) => o.square === best.to || o.duties.includes(best.to))) {
      return { kind: 'overloaded-piece' }
    }
  }
  if (best.captured) {
    // Not free when the opponent wins back similar value elsewhere in the same line
    // (e.g. Nxd5 Bxd1 Rxd1: the queens are traded, nothing is won for free).
    const recouped = comparison?.bestCaptureRecouped
    if (recouped && comparison) {
      const recaptureIndex = comparison.best.steps.findIndex((s) => s.move === recouped.recapture)
      const followUp = comparison.best.steps[recaptureIndex + 1]?.move ?? null
      // Taking something else right after the recapture is a tactic (removing the defender,
      // e.g. Bxf3 gxf3 Qxg5), not a plain trade.
      const tactical = followUp?.captured && followUp.to !== recouped.recapture.to
      if (!tactical) {
        return {
          kind: 'trade-capture',
          captured: recouped.captured,
          recapture: recouped.recapture,
          followUp,
          startBalance: comparison.best.startBalance,
          endBalance: comparison.best.endBalance,
        }
      }
    }
    const see = staticExchange(fenBefore, best.to, color)
    if (see >= 2) {
      return { kind: 'free-capture', gain: see }
    }
    if (motifs.includes('missed-free-piece')) {
      return { kind: 'tactical-capture', followUp: solutionSteps[2]?.move ?? null }
    }
  }

  // Rescues a hanging piece from its current square.
  const hangingBefore = hangingPieces(fenBefore, color)
  if (hangingBefore.includes(best.from) && !hangingPieces(best.fenAfter, color).includes(best.to)) {
    return { kind: 'saves-piece', piece: best.piece, from: best.from }
  }
  if (best.castling) return { kind: 'castle' }

  // Defends another hanging/threatened piece (including pawns lost in the refutation PV).
  const defended = detectDefendsPiece(fenBefore, best, color, enemy, afterOutcome)
  if (defended) {
    return { kind: 'defends-piece', target: defended, fromSquare: best.to }
  }

  // Eliminates the attacker that would punish the played move.
  const threatMove = refutationSteps[0]?.move ?? null
  if (best.captured && threatMove && best.to === threatMove.from) {
    return { kind: 'captures-attacker', captured: best.captured, square: best.to }
  }

  // Prevents a concrete fork, pin, skewer, mate, or losing invasion from `afterPlayedPv`.
  const blocked = detectBlocksThreat(played, best, color, motifs, refutationSteps, afterOutcome)
  if (blocked) return blocked

  // Quiet move (or pawn capture) that wins material in the 2-4 ply PV.
  if (bestOutcome && bestOutcome.netMaterialDelta >= 1) {
    return {
      kind: 'wins-material',
      gain: bestOutcome.netMaterialDelta,
      target: bestOutcome.wonPiece,
      followUp: solutionSteps[2]?.move ?? null,
    }
  }

  if (best.captured) return { kind: 'capture' }

  const directForks = forkTargets(best.fenAfter, best.to)
  if (directForks.length >= 2 && staticExchange(best.fenAfter, best.to, enemy) === 0) {
    return { kind: 'fork', targetCount: directForks.length }
  }

  // Attacks an enemy minor/major piece, especially forcing it to retreat in `bestPv[1]`.
  if (bestOutcome?.chasedPiece) {
    return {
      kind: 'attacks-piece',
      target: { piece: bestOutcome.chasedPiece.piece, square: bestOutcome.chasedPiece.from },
      chasedTo: bestOutcome.chasedPiece.to,
    }
  }
  if (bestOutcome?.attackedTarget && staticExchange(best.fenAfter, best.to, enemy) === 0) {
    return { kind: 'attacks-piece', target: bestOutcome.attackedTarget, chasedTo: null }
  }

  if (best.check) return { kind: 'gives-check' }
  const backRank = color === 'white' ? '1' : '8'
  if ((best.piece === 'n' || best.piece === 'b') && best.from.endsWith(backRank)) {
    return { kind: 'develops' }
  }
  if (best.piece === 'r' && isOpenFileForColor(best.fenAfter, best.to[0] ?? 'e', color)) {
    return { kind: 'active-rook', file: best.to[0] ?? 'e' }
  }
  if (CENTRAL_SQUARES.has(best.to)) {
    return { kind: 'central-control', square: best.to }
  }

  const followUp = solutionSteps[2]?.move ?? solutionSteps[1]?.move ?? null
  return { kind: 'position', followUp }
}

function isOpenFileForColor(fen: string, file: string, color: Color): boolean {
  try {
    const board = new Chess(fen).board()
    const col = file.charCodeAt(0) - 'a'.charCodeAt(0)
    if (col < 0 || col > 7) return false
    const friendly = color === 'white' ? 'w' : 'b'
    for (let r = 0; r < 8; r++) {
      const cell = board[r]?.[col]
      if (cell && cell.type === 'p' && cell.color === friendly) return false
    }
    return true
  } catch {
    return false
  }
}

function classifyPlayedReason(
  fenBefore: string,
  played: MoveDetails,
  best: MoveDetails,
  color: Color,
  motifs: readonly Motif[],
  afterPlayedPv: readonly string[],
  comparison: LineComparison | null = null,
): PlayedReason {
  const enemy: Color = color === 'white' ? 'black' : 'white'
  if (motifs.includes('walked-into-mate')) return { kind: 'walked-into-mate' }
  if (motifs.includes('allowed-fork')) return { kind: 'allowed-fork' }
  if (motifs.includes('allowed-pin')) return { kind: 'allowed-pin' }
  if (motifs.includes('allowed-skewer')) return { kind: 'allowed-skewer' }
  if (
    motifs.includes('discovered-attack') &&
    afterPlayedPv[0] &&
    moveTactics(played.fenAfter, afterPlayedPv[0]).discoveredAttack
  ) {
    return { kind: 'allowed-discovered-attack' }
  }
  if (
    motifs.includes('overloaded-piece') &&
    overloadedPieces(played.fenAfter, color === 'white' ? 'w' : 'b').length > 0
  ) {
    return { kind: 'overloaded-piece' }
  }
  if (motifs.includes('hanging-piece')) {
    const hanging = hangingPieces(played.fenAfter, color)
    const square = hanging.includes(played.to) ? played.to : hanging[0]
    const threat = square ? cheapestCapturer(played.fenAfter, square, enemy) : null
    return { kind: 'hanging-piece', threat }
  }
  if (motifs.includes('missed-free-piece') && best.captured) {
    if (!comparison?.bestCaptureRecouped && staticExchange(fenBefore, best.to, color) >= 2) {
      return { kind: 'missed-free-piece', targetSquare: best.to, targetPiece: best.captured }
    }
    return { kind: 'missed-tactic' }
  }
  if (motifs.includes('missed-mate')) return { kind: 'missed-mate' }
  if (motifs.includes('blew-winning-position')) return { kind: 'blew-winning' }
  if (motifs.includes('time-pressure')) return { kind: 'time-pressure' }
  // Fallback: if the played move actually left a piece statically hanging even without the tag.
  const hanging = hangingPieces(played.fenAfter, color)
  if (hanging.length > 0) {
    const square = hanging.includes(played.to) ? played.to : hanging[0]
    const threat = square ? cheapestCapturer(played.fenAfter, square, enemy) : null
    if (threat) return { kind: 'hanging-piece', threat }
  }
  return { kind: 'general' }
}
