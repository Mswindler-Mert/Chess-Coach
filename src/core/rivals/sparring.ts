import { Chess, type PieceSymbol, type Square } from 'chess.js'
import { cheapestCapturer, hangingPieces, type ThreatCapture } from '../analysis/hanging'
import { forkTargets, lineTactics } from '../analysis/tactics'
import type { PositionEval, Score } from '../analysis/types'
import { winPercent } from '../analysis/winPercent'
import type { Color, TimeClass } from '../games/model'
import type { HungPieceType, PlayerDiagnosis, ReplyKey } from '../stats/diagnosis'
import { bookFenKey, type ScoutProfile } from './scout'

export type BotChoiceSource = 'book' | 'style' | 'nemesis-opening' | 'provoke'

export interface BotMoveDecision {
  uci: string
  san: string
  source: BotChoiceSource
  /** Share (0–1) when chosen from the rival's real opening book. */
  bookShare?: number
  /** Tag explaining why the Weakness Hunter chose this provocation. */
  provocation?:
    'nemesis-opening' | 'fork-trap' | 'pin-pressure' | 'target-weak-piece' | 'keep-tension'
}

export type SlipKind = 'hung-piece' | 'walked-into-fork' | 'walked-into-mate' | 'big-loss'

export type SparringTempo = 'unlimited' | '5+0' | '3+2'

export const TIME_TROUBLE_SECONDS = 45

export const TEMPO_CONFIGS: Record<
  SparringTempo,
  { initialMs: number; incrementMs: number; timeClass: TimeClass; timeControl: string }
> = {
  unlimited: { initialMs: 0, incrementMs: 0, timeClass: 'rapid', timeControl: '-' },
  '5+0': { initialMs: 300_000, incrementMs: 0, timeClass: 'blitz', timeControl: '300' },
  '3+2': { initialMs: 180_000, incrementMs: 2_000, timeClass: 'blitz', timeControl: '180+2' },
}

export interface SparringSlip {
  ply: number
  moveNumber: number
  playedSan: string
  playedUci: string
  bestUci: string | null
  /** Opponent's strongest punishing move after this slip, if available. */
  punishUci: string | null
  kind: SlipKind
  loss: number
  threat?: ThreatCapture
  matchesHabit: boolean
  remainingSeconds?: number
  inTimeTrouble?: boolean
}

function scoreToCp(score: Score): number {
  if (score.type === 'cp') return score.value
  if (score.value === 0) return -10_000
  return score.value > 0 ? 9000 - score.value * 20 : -9000 - score.value * 20
}

function tryUciMove(fen: string, uci: string) {
  try {
    const chess = new Chess(fen)
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
    })
    return { move, fenAfter: chess.fen(), chessAfter: chess }
  } catch {
    return null
  }
}

/** Allowed centipawn drop from best move depending on the scouted player's rating. */
function maxAllowedDropCp(rating: number, isHumanSlip: boolean): number {
  if (rating < 550) return isHumanSlip ? 320 : 165
  if (rating < 850) return isHumanSlip ? 250 : 120
  if (rating < 1200) return isHumanSlip ? 170 : 80
  if (rating < 1600) return isHumanSlip ? 110 : 50
  return isHumanSlip ? 65 : 28
}

/**
 * Mode A — "Friend Clone":
 * 1) Plays directly from the friend's real opening tree in the first 16 plies (weighted by how often they play it).
 * 2) Out of book, scores MultiPV candidates using the friend's Style DNA and Elo error window.
 */
export function pickCloneMove(params: {
  fen: string
  candidates: readonly PositionEval[]
  scout: ScoutProfile
  ply: number
  rng?: () => number
}): BotMoveDecision | null {
  const { fen, candidates, scout, ply, rng = Math.random } = params

  // 1. Real Opening Book lookup (first 16 plies)
  if (ply < 16) {
    const entries = scout.openingBook[bookFenKey(fen)] ?? []
    const legalEntries = entries
      .map((entry) => ({ entry, applied: tryUciMove(fen, entry.uci) }))
      .filter((x) => x.applied !== null)
    const totalCount = legalEntries.reduce((s, x) => s + x.entry.count, 0)
    if (totalCount > 0) {
      let roll = rng() * totalCount
      for (const { entry, applied } of legalEntries) {
        roll -= entry.count
        if (roll <= 0) {
          return {
            uci: entry.uci,
            san: applied!.move.san,
            source: 'book',
            bookShare: entry.count / totalCount,
          }
        }
      }
      const first = legalEntries[0]!
      return {
        uci: first.entry.uci,
        san: first.applied!.move.san,
        source: 'book',
        bookShare: first.entry.count / totalCount,
      }
    }
  }

  // 2. Style-scored candidate selection
  const valid = candidates
    .filter((c): c is PositionEval & { bestMove: string } => Boolean(c.bestMove))
    .map((c) => ({ eval: c, applied: tryUciMove(fen, c.bestMove) }))
    .filter((x) => x.applied !== null)

  if (valid.length === 0) {
    const fallback = new Chess(fen).moves({ verbose: true })[0]
    return fallback ? { uci: fallback.lan, san: fallback.san, source: 'style' } : null
  }

  const bestCp = Math.max(...valid.map((v) => scoreToCp(v.eval.score)))
  const slipChance = scout.avgRating < 650 ? 0.25 : scout.avgRating < 1000 ? 0.16 : 0.08
  const maxDrop = maxAllowedDropCp(scout.avgRating, rng() < slipChance)
  const pool = valid.filter((v) => bestCp - scoreToCp(v.eval.score) <= maxDrop)
  const choices = pool.length > 0 ? pool : [valid[0]!]

  const botColor: Color = fen.split(' ')[1] === 'w' ? 'white' : 'black'
  let bestChoice = choices[0]!
  let bestStyleScore = -Infinity

  for (const item of choices) {
    const { move, fenAfter } = item.applied!
    const cpLoss = bestCp - scoreToCp(item.eval.score)
    let style = -cpLoss * 0.35

    if (scout.archetype === 'early-queen' || scout.earlyQueenRate >= 0.25) {
      if (ply < 16 && move.piece === 'q') style += 55
      if (move.san.includes('+')) style += 35
    }
    if (scout.archetype === 'blitzkrieg' || scout.aggression >= 60) {
      if (move.san.includes('+')) style += 40
      if (move.isCapture()) style += 24
    }
    if (scout.archetype === 'simplifier' || scout.tradeRate >= 65) {
      if (move.isCapture()) style += 45
    }
    if (scout.archetype === 'endgame-grinder') {
      if (hangingPieces(fenAfter, botColor).length === 0) style += 25
    }

    // Small human jitter so rematches don't play identically move-for-move
    style += rng() * 12

    if (style > bestStyleScore) {
      bestStyleScore = style
      bestChoice = item
    }
  }

  return {
    uci: bestChoice.eval.bestMove,
    san: bestChoice.applied!.move.san,
    source: 'style',
  }
}

const NEMESIS_BLACK_UCI: Partial<Record<ReplyKey, string>> = {
  'e4-d5': 'd7d5',
  'e4-c5': 'c7c5',
  'e4-e6': 'e7e6',
  'e4-c6': 'c7c6',
  'e4-e5': 'e7e5',
}

/**
 * Mode B — "Weakness Hunter (Shadow Bot)":
 * Reads the user's Personal Diagnosis and deliberately steers the game into their
 * worst openings, fork/pin traps, and piece-hanging tension without playing unsound moves.
 */
export function pickWeaknessHunterMove(params: {
  fen: string
  candidates: readonly PositionEval[]
  diagnosis: PlayerDiagnosis | null
  ply: number
}): BotMoveDecision | null {
  const { fen, candidates, diagnosis, ply } = params
  const botColor: Color = fen.split(' ')[1] === 'w' ? 'white' : 'black'
  const userColor: Color = botColor === 'white' ? 'black' : 'white'
  const botLetter = botColor === 'white' ? 'w' : 'b'
  const userLetter = userColor === 'white' ? 'w' : 'b'

  // 1. Deliberate Nemesis Opening selection!
  if (ply === 1 && botColor === 'black') {
    // User played 1.e4 (fen has white pawn on e4)
    const targetReply =
      diagnosis?.nemesisReply?.color === 'white' ? diagnosis.nemesisReply.key : 'e4-d5'
    const uci = NEMESIS_BLACK_UCI[targetReply] ?? 'd7d5'
    const applied = tryUciMove(fen, uci)
    if (applied) {
      return {
        uci,
        san: applied.move.san,
        source: 'nemesis-opening',
        provocation: 'nemesis-opening',
      }
    }
  }

  // If bot is White and user struggles vs Early Queen, test them on move 2 (1.e4 e5 2.Qh5)!
  if (
    ply === 2 &&
    botColor === 'white' &&
    diagnosis?.openingReplies.some((r) => r.key === 'vs-early-queen')
  ) {
    const applied = tryUciMove(fen, 'd1h5')
    if (applied) {
      return {
        uci: 'd1h5',
        san: applied.move.san,
        source: 'nemesis-opening',
        provocation: 'nemesis-opening',
      }
    }
  }

  const valid = candidates
    .filter((c): c is PositionEval & { bestMove: string } => Boolean(c.bestMove))
    .map((c) => ({ eval: c, applied: tryUciMove(fen, c.bestMove) }))
    .filter((x) => x.applied !== null)

  if (valid.length === 0) {
    const fallback = new Chess(fen).moves({ verbose: true })[0]
    return fallback ? { uci: fallback.lan, san: fallback.san, source: 'provoke' } : null
  }

  const bestCp = Math.max(...valid.map((v) => scoreToCp(v.eval.score)))
  // Keep moves objectively strong (within 65cp of engine #1) so it teaches real chess!
  const soundPool = valid.filter((v) => bestCp - scoreToCp(v.eval.score) <= 65)
  const pool = soundPool.length > 0 ? soundPool : [valid[0]!]

  const targetWeakPiece: HungPieceType | null = diagnosis?.worstPiece ?? 'n'

  let chosen = pool[0]!
  let chosenScore = -Infinity
  let chosenTag: BotMoveDecision['provocation'] = 'keep-tension'

  for (const item of pool) {
    const { move, fenAfter, chessAfter } = item.applied!
    const cpLoss = bestCp - scoreToCp(item.eval.score)
    let score = -cpLoss * 0.5
    let tag: BotMoveDecision['provocation'] = 'keep-tension'

    // Bonus 1: Creates a fork threat!
    if (forkTargets(fenAfter, move.to).length >= 2) {
      score += 55
      tag = 'fork-trap'
    }

    // Bonus 2: Creates a pin or skewer!
    if (lineTactics(fenAfter, move.to).length > 0) {
      score += 45
      tag = 'pin-pressure'
    }

    // Bonus 3: Attacks the user's pieces (especially undefended or their worstPiece!)
    for (const row of chessAfter.board()) {
      for (const cell of row) {
        if (!cell || cell.color !== userLetter || cell.type === 'k' || cell.type === 'p') continue
        if (!chessAfter.attackers(cell.square, botLetter).includes(move.to as Square)) continue
        const undefended = !chessAfter.isAttacked(cell.square, userLetter)
        if (undefended) {
          score += 40
          tag = 'target-weak-piece'
        } else if (cell.type === targetWeakPiece) {
          score += 28
          tag = 'target-weak-piece'
        } else {
          score += 14
        }
      }
    }

    // Bonus 4: Keep queens and knights on the board in the opening/early middlegame to maximize tactical tests
    if (ply < 30 && move.isCapture() && move.captured === 'q' && move.piece === 'q') {
      score -= 25
    }

    if (score > chosenScore) {
      chosenScore = score
      chosen = item
      chosenTag = tag
    }
  }

  return {
    uci: chosen.eval.bestMove,
    san: chosen.applied!.move.san,
    source: 'provoke',
    provocation: chosenTag,
  }
}

/**
 * Checks whether the user's sparring move just repeated one of their signature bad habits
 * (putting a piece en prise / walking into a fork or mate / big win% blunder).
 */
export function inspectUserSparringMove(params: {
  ply: number
  fenBefore: string
  fenAfter: string
  playedUci: string
  playedSan: string
  userColor: Color
  evalBefore: PositionEval | null
  evalAfter: PositionEval | null
  diagnosis: PlayerDiagnosis | null
  remainingSeconds?: number | null
}): SparringSlip | null {
  const {
    ply,
    fenBefore,
    fenAfter,
    playedUci,
    playedSan,
    userColor,
    evalBefore,
    evalAfter,
    diagnosis,
    remainingSeconds,
  } = params

  if (evalBefore?.bestMove === playedUci) return null

  const enemy: Color = userColor === 'white' ? 'black' : 'white'
  const winBefore = evalBefore ? winPercent(evalBefore.score) : 50
  const winAfter = evalAfter ? 100 - winPercent(evalAfter.score) : winBefore
  const loss = Math.max(0, winBefore - winAfter)
  const punishUci = evalAfter?.bestMove ?? null
  const inTimeTrouble =
    typeof remainingSeconds === 'number' && remainingSeconds < TIME_TROUBLE_SECONDS
  const clockFields =
    typeof remainingSeconds === 'number' ? { remainingSeconds, inTimeTrouble } : {}

  // Check if opponent now has forced mate
  if (evalAfter?.score.type === 'mate' && evalAfter.score.value > 0 && evalAfter.score.value <= 3) {
    return {
      ply,
      moveNumber: Math.ceil(ply / 2),
      playedSan,
      playedUci,
      bestUci: evalBefore?.bestMove ?? null,
      punishUci,
      kind: 'walked-into-mate',
      loss: Math.max(loss, 35),
      matchesHabit: true,
      ...clockFields,
    }
  }

  // Check newly undefended ("boşa koyulan") minor/major pieces!
  const beforeHung = new Set(hangingPieces(fenBefore, userColor))
  const afterHung = hangingPieces(fenAfter, userColor)
  const movedTo = playedUci.slice(2, 4)
  const newlyHung = afterHung.filter((sq) => !beforeHung.has(sq) || sq === movedTo)

  if (newlyHung.length > 0 && loss >= 10) {
    const sq = newlyHung[0]!
    const threat = cheapestCapturer(fenAfter, sq, enemy) ?? undefined
    const matchesPiece =
      threat && diagnosis?.worstPiece
        ? (threat.targetPiece as PieceSymbol) === diagnosis.worstPiece
        : true
    return {
      ply,
      moveNumber: Math.ceil(ply / 2),
      playedSan,
      playedUci,
      bestUci: evalBefore?.bestMove ?? null,
      punishUci,
      kind: 'hung-piece',
      loss,
      threat,
      matchesHabit: matchesPiece,
      ...clockFields,
    }
  }

  // Check if opponent's best reply is a fork
  if (punishUci && loss >= 16) {
    const replyApplied = tryUciMove(fenAfter, punishUci)
    if (replyApplied && forkTargets(replyApplied.fenAfter, replyApplied.move.to).length >= 2) {
      return {
        ply,
        moveNumber: Math.ceil(ply / 2),
        playedSan,
        playedUci,
        bestUci: evalBefore?.bestMove ?? null,
        punishUci,
        kind: 'walked-into-fork',
        loss,
        matchesHabit: true,
        ...clockFields,
      }
    }
  }

  if (loss >= 18) {
    return {
      ply,
      moveNumber: Math.ceil(ply / 2),
      playedSan,
      playedUci,
      bestUci: evalBefore?.bestMove ?? null,
      punishUci,
      kind: 'big-loss',
      loss,
      matchesHabit: false,
      ...clockFields,
    }
  }

  return null
}
