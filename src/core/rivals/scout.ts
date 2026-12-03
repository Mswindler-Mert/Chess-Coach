import type { Color, Game } from '../games/model'
import { userOf } from '../games/model'
import { buildReplay, fenAt } from '../games/replay'
import type { PlayerDiagnosis } from '../stats/diagnosis'
import type { HeadToHeadReport } from './headToHead'

export type RivalArchetype =
  'early-queen' | 'blitzkrieg' | 'simplifier' | 'endgame-grinder' | 'balanced'

export type RivalWeakness =
  'overextends-queen' | 'fades-late' | 'time-trouble' | 'early-traps' | 'predictable-opening'

export interface BookEntry {
  uci: string
  san: string
  count: number
  wins: number
}

export interface OpeningHabit {
  san: string
  count: number
  share: number
  winRate: number
  guideId?: string
  lineId?: string
}

export interface ScoutProfile {
  username: string
  games: number
  avgRating: number
  winRate: number
  archetype: RivalArchetype
  /** Share of games (0–1) where the rival moves their Queen in the first 6 moves. */
  earlyQueenRate: number
  /** 0–100 score reflecting early checks, attacks, and decisive short games. */
  aggression: number
  /** 0–100 score reflecting how eagerly the rival trades pieces in the first 16 moves. */
  tradeRate: number
  avgMoves: number
  shortWinRate: number
  longWinRate: number
  longGames: number
  timeoutLossShare: number
  quickMateLossShare: number
  whiteFirstMoves: OpeningHabit[]
  blackVsE4: OpeningHabit[]
  blackVsD4: OpeningHabit[]
  /** Position key -> moves the rival actually played in the first 16 plies. */
  openingBook: Record<string, BookEntry[]>
  weaknesses: RivalWeakness[]
}

export type BattlePlanKind =
  | 'punish-early-queen'
  | 'prepare-e4-reply'
  | 'prepare-white-move'
  | 'drag-to-endgame'
  | 'press-clock'
  | 'attack-king'
  | 'guard-hung-piece'
  | 'survive-collapse-phase'

export interface BattlePlanItem {
  kind: BattlePlanKind
  params: Record<string, string | number>
  guideId?: string
  lineId?: string
  actionRoute?: 'hanging' | 'puzzles'
}

/** Position key ignoring halfmove/fullmove counters so transpositions match in the book. */
export function bookFenKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ')
}

const BLACK_VS_E4_GUIDES: Record<string, { guideId: string; lineId: string }> = {
  e5: { guideId: 'italian', lineId: 'giuoco-piano' },
  d5: { guideId: 'e4-responses', lineId: 'scandinavian' },
  c5: { guideId: 'e4-responses', lineId: 'sicilian' },
  e6: { guideId: 'e4-responses', lineId: 'french' },
  c6: { guideId: 'e4-responses', lineId: 'caro-kann-white' },
}

const WHITE_MOVE_GUIDES: Record<string, { guideId: string; lineId: string }> = {
  e4: { guideId: 'classical-e5', lineId: 'vs-italian' },
  d4: { guideId: 'qgd', lineId: 'main' },
}

interface HabitAcc {
  count: number
  wins: number
}

function toHabits(
  map: Map<string, HabitAcc>,
  total: number,
  guideLookup?: Record<string, { guideId: string; lineId: string }>,
): OpeningHabit[] {
  return [...map.entries()]
    .map(([san, acc]) => {
      const link = guideLookup?.[san]
      return {
        san,
        count: acc.count,
        share: total > 0 ? acc.count / total : 0,
        winRate: acc.count > 0 ? acc.wins / acc.count : 0,
        ...(link ?? {}),
      }
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 4)
}

/**
 * Extracts a player's Chess Style DNA, Opening Habits, Real Opening Book (first 16 plies),
 * and Weaknesses from their games (`game.userColor` must be the scouted player's colour).
 */
export function buildScoutProfile(username: string, games: readonly Game[]): ScoutProfile {
  if (games.length === 0) {
    return {
      username,
      games: 0,
      avgRating: 600,
      winRate: 0,
      archetype: 'balanced',
      earlyQueenRate: 0,
      aggression: 50,
      tradeRate: 50,
      avgMoves: 25,
      shortWinRate: 0,
      longWinRate: 0,
      longGames: 0,
      timeoutLossShare: 0,
      quickMateLossShare: 0,
      whiteFirstMoves: [],
      blackVsE4: [],
      blackVsD4: [],
      openingBook: {},
      weaknesses: [],
    }
  }

  let ratingSum = 0
  let wins = 0
  let losses = 0
  let timeoutLosses = 0
  let quickMateLosses = 0
  let totalPlies = 0
  let shortGames = 0
  let shortWins = 0
  let longGames = 0
  let longWins = 0
  let parsedGames = 0
  let earlyQueenGames = 0
  let earlyChecks = 0
  let earlyCaptures = 0

  const whiteFirst = new Map<string, HabitAcc>()
  let whiteTotal = 0
  const vsE4 = new Map<string, HabitAcc>()
  let vsE4Total = 0
  const vsD4 = new Map<string, HabitAcc>()
  let vsD4Total = 0

  const bookMap = new Map<string, Map<string, BookEntry>>()

  for (const game of games) {
    const me = userOf(game)
    ratingSum += me.rating
    const isWin = game.outcome === 'win'
    if (isWin) wins++
    if (game.outcome === 'loss') {
      losses++
      if (game.resultCode === 'timeout' || game.resultCode === 'abandoned') timeoutLosses++
    }

    let replay
    try {
      replay = buildReplay(game.pgn)
    } catch {
      replay = null
    }

    const plies = replay ? replay.moves.length : (game.plies ?? 40)
    totalPlies += plies
    if (plies >= 50) {
      longGames++
      if (isWin) longWins++
    } else {
      shortGames++
      if (isWin) shortWins++
    }
    if (game.outcome === 'loss' && game.resultCode === 'checkmated' && plies <= 36) {
      quickMateLosses++
    }

    if (!replay || replay.moves.length === 0) continue
    parsedGames++

    // Opening habits
    const m1 = replay.moves[0]?.san
    const m2 = replay.moves[1]?.san
    if (game.userColor === 'white' && m1) {
      whiteTotal++
      const cur = whiteFirst.get(m1) ?? { count: 0, wins: 0 }
      cur.count++
      if (isWin) cur.wins++
      whiteFirst.set(m1, cur)
    } else if (game.userColor === 'black' && m1 && m2) {
      if (m1 === 'e4') {
        vsE4Total++
        const cur = vsE4.get(m2) ?? { count: 0, wins: 0 }
        cur.count++
        if (isWin) cur.wins++
        vsE4.set(m2, cur)
      } else if (m1 === 'd4') {
        vsD4Total++
        const cur = vsD4.get(m2) ?? { count: 0, wins: 0 }
        cur.count++
        if (isWin) cur.wins++
        vsD4.set(m2, cur)
      }
    }

    // Style DNA & 16-ply real opening book
    let movedQueenEarly = false
    const whiteStarts = replay.startFen.split(' ')[1] !== 'b'
    replay.moves.forEach((mv, idx) => {
      const mover: Color = (idx % 2 === 0) === whiteStarts ? 'white' : 'black'
      if (mover !== game.userColor) return

      if (idx < 12 && mv.piece === 'q') movedQueenEarly = true
      if (idx < 24 && (mv.san.includes('+') || mv.san.includes('#'))) earlyChecks++
      if (idx < 32 && mv.capture) earlyCaptures++

      if (idx < 16) {
        const key = bookFenKey(fenAt(replay, idx))
        let byMove = bookMap.get(key)
        if (!byMove) {
          byMove = new Map()
          bookMap.set(key, byMove)
        }
        const entry = byMove.get(mv.uci) ?? { uci: mv.uci, san: mv.san, count: 0, wins: 0 }
        entry.count++
        if (isWin) entry.wins++
        byMove.set(mv.uci, entry)
      }
    })

    if (movedQueenEarly) earlyQueenGames++
  }

  const n = games.length
  const p = Math.max(1, parsedGames)
  const earlyQueenRate = earlyQueenGames / p
  const checksPerGame = earlyChecks / p
  const capturesPerGame = earlyCaptures / p
  const avgMoves = Math.round(totalPlies / n / 2)

  const aggression = Math.min(
    100,
    Math.round(
      earlyQueenRate * 45 + Math.min(1, checksPerGame / 2.2) * 35 + (avgMoves < 24 ? 20 : 8),
    ),
  )
  const tradeRate = Math.min(100, Math.round(Math.min(1, capturesPerGame / 4.5) * 100))

  const shortWinRate = shortGames > 0 ? shortWins / shortGames : 0
  const longWinRate = longGames > 0 ? longWins / longGames : 0
  const timeoutLossShare = losses > 0 ? timeoutLosses / losses : 0
  const quickMateLossShare = losses > 0 ? quickMateLosses / losses : 0

  const whiteFirstMoves = toHabits(whiteFirst, whiteTotal, WHITE_MOVE_GUIDES)
  const blackVsE4 = toHabits(vsE4, vsE4Total, BLACK_VS_E4_GUIDES)
  const blackVsD4 = toHabits(vsD4, vsD4Total)

  let archetype: RivalArchetype = 'balanced'
  if (earlyQueenRate >= 0.28) archetype = 'early-queen'
  else if (aggression >= 62 && avgMoves <= 27) archetype = 'blitzkrieg'
  else if (tradeRate >= 68) archetype = 'simplifier'
  else if (avgMoves >= 32 && longWinRate >= shortWinRate) archetype = 'endgame-grinder'

  const weaknesses: RivalWeakness[] = []
  if (earlyQueenRate >= 0.25) weaknesses.push('overextends-queen')
  if (longGames >= 2 && (longWinRate < 0.42 || shortWinRate - longWinRate >= 0.15)) {
    weaknesses.push('fades-late')
  }
  if (losses >= 2 && timeoutLossShare >= 0.3) weaknesses.push('time-trouble')
  if (losses >= 2 && quickMateLossShare >= 0.3) weaknesses.push('early-traps')
  if ((whiteFirstMoves[0]?.share ?? 0) >= 0.75 || (blackVsE4[0]?.share ?? 0) >= 0.7) {
    weaknesses.push('predictable-opening')
  }

  const openingBook: Record<string, BookEntry[]> = {}
  for (const [key, moveMap] of bookMap.entries()) {
    openingBook[key] = [...moveMap.values()].sort((a, b) => b.count - a.count)
  }

  return {
    username,
    games: n,
    avgRating: Math.round(ratingSum / n),
    winRate: wins / n,
    archetype,
    earlyQueenRate,
    aggression,
    tradeRate,
    avgMoves,
    shortWinRate,
    longWinRate,
    longGames,
    timeoutLossShare,
    quickMateLossShare,
    whiteFirstMoves,
    blackVsE4,
    blackVsD4,
    openingBook,
    weaknesses,
  }
}

/**
 * Turns a user's head-to-head games into games from the RIVAL's point of view,
 * so `buildScoutProfile` can still profile an opponent even when offline!
 */
export function invertGamesForRival(rivalUsername: string, games: readonly Game[]): Game[] {
  const target = rivalUsername.trim().toLowerCase()
  return games
    .filter((g) => {
      const opp = g.userColor === 'white' ? g.black : g.white
      return opp.username.trim().toLowerCase() === target
    })
    .map((g) => ({
      ...g,
      username: target,
      userColor: g.userColor === 'white' ? 'black' : 'white',
      outcome: g.outcome === 'win' ? 'loss' : g.outcome === 'loss' ? 'win' : 'draw',
      resultCode: g.outcome === 'win' ? g.endReason : g.outcome === 'loss' ? 'win' : g.resultCode,
    }))
}

/**
 * Combines the rival's Scout Profile + Head-to-Head + User's Diagnosis into a concrete
 * 3–4 point match plan before playing that friend.
 */
export function buildBattlePlan(
  scout: ScoutProfile | null,
  userDiagnosis: PlayerDiagnosis | null,
  h2h: HeadToHeadReport | null,
): BattlePlanItem[] {
  const plan: BattlePlanItem[] = []

  if (scout && scout.earlyQueenRate >= 0.25) {
    plan.push({
      kind: 'punish-early-queen',
      params: { pct: Math.round(scout.earlyQueenRate * 100) },
      guideId: 'anti-traps',
      lineId: 'wayward-queen',
    })
  }

  const topVsE4 = scout?.blackVsE4[0]
  if (topVsE4 && topVsE4.count >= 2 && topVsE4.share >= 0.35) {
    plan.push({
      kind: 'prepare-e4-reply',
      params: { move: topVsE4.san, pct: Math.round(topVsE4.share * 100) },
      guideId: topVsE4.guideId,
      lineId: topVsE4.lineId,
    })
  } else if (scout?.whiteFirstMoves[0] && scout.whiteFirstMoves[0].count >= 2) {
    const wf = scout.whiteFirstMoves[0]
    plan.push({
      kind: 'prepare-white-move',
      params: { move: wf.san, pct: Math.round(wf.share * 100) },
      guideId: wf.guideId,
      lineId: wf.lineId,
    })
  }

  if (scout?.weaknesses.includes('fades-late')) {
    plan.push({
      kind: 'drag-to-endgame',
      params: { win: Math.round(scout.longWinRate * 100) },
    })
  } else if (scout?.weaknesses.includes('time-trouble')) {
    plan.push({
      kind: 'press-clock',
      params: { pct: Math.round(scout.timeoutLossShare * 100) },
    })
  } else if (scout?.weaknesses.includes('early-traps')) {
    plan.push({
      kind: 'attack-king',
      params: { pct: Math.round(scout.quickMateLossShare * 100) },
    })
  }

  const targetDiag = (h2h && h2h.analyzedGames > 0 ? h2h.diagnosis : null) ?? userDiagnosis
  if (targetDiag?.worstPiece && targetDiag.hungPieces[0]) {
    plan.push({
      kind: 'guard-hung-piece',
      params: {
        piece: targetDiag.worstPiece,
        count: targetDiag.hungPieces[0].count,
      },
      actionRoute: 'hanging',
    })
  } else if (targetDiag?.worstBucket) {
    plan.push({
      kind: 'survive-collapse-phase',
      params: { range: targetDiag.worstBucket },
      actionRoute: 'puzzles',
    })
  }

  return plan.slice(0, 4)
}
