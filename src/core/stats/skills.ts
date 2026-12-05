import { moveAccuracy } from '../analysis/accuracy'
import type { Motif } from '../analysis/motifs'
import type { GameAnalysis, MoveClass } from '../analysis/types'
import type { Game } from '../games/model'
import { parseTimeControl } from '../games/timeControl'
import type { GameErrors } from './dashboard'

const DAY_MS = 24 * 60 * 60 * 1000
const WINDOW_MS = 14 * DAY_MS

const SERIOUS: readonly MoveClass[] = ['mistake', 'blunder']
const TACTICAL_MOTIFS: ReadonlySet<Motif> = new Set([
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
])

export type SkillAxisKey =
  'opening' | 'tactics' | 'endgame' | 'finishing' | 'resilience' | 'timeManagement'

export interface SkillAxis {
  key: SkillAxisKey
  /** 0–100 score, or null when there is not enough data for this axis. */
  score: number | null
  sampleSize: number
}

export interface SkillRadarReport {
  axes: SkillAxis[]
  analyzedGames: number
  overall: number | null
}

export interface SkillGameInput {
  game: Game
  analysis: GameAnalysis
  motifs: readonly Motif[][]
}

const mean = (values: readonly number[]): number | null =>
  values.length > 0 ? values.reduce((s, v) => s + v, 0) / values.length : null

const clampScore = (value: number): number => Math.round(Math.max(0, Math.min(100, value)))

/**
 * Computes Aimchess-style 6-axis skill scores (0–100) from the user's analysed games:
 * Opening, Tactics, Endgame, Finishing, Resilience, Time Management.
 */
export function computeSkillRadar(entries: readonly SkillGameInput[]): SkillRadarReport {
  const openingAccs: number[] = []
  const endgameAccs: number[] = []
  const behindAccs: number[] = []

  let tacticalErrors = 0
  let winningGames = 0
  let convertedPoints = 0
  let blewWinningGames = 0
  let toughGames = 0
  let savedPoints = 0
  let liveGames = 0
  let timeoutLosses = 0
  let timePressureErrors = 0

  for (const { game, analysis, motifs } of entries) {
    let hadWinning = false
    let hadBlew = false
    let hadTough = false

    const tc = parseTimeControl(game.timeControl)
    const isLive = tc?.kind === 'live' && game.timeClass !== 'daily'
    if (isLive) {
      liveGames++
      if (game.outcome === 'loss' && game.endReason === 'timeout') timeoutLosses++
    }

    analysis.moves.forEach((move, idx) => {
      if (move.color !== game.userColor) return
      const acc = moveAccuracy(move.winBefore, move.winAfter)
      if (move.phase === 'opening') openingAccs.push(acc)
      if (move.phase === 'endgame') endgameAccs.push(acc)

      if (move.winBefore >= 75 || move.winAfter >= 75) hadWinning = true
      if (move.winBefore <= 35) {
        hadTough = true
        if (move.winBefore > 5) behindAccs.push(acc)
      }

      const moveMotifs = motifs[idx] ?? []
      if (SERIOUS.includes(move.moveClass)) {
        if (moveMotifs.some((m) => TACTICAL_MOTIFS.has(m))) tacticalErrors++
        if (moveMotifs.includes('blew-winning-position') || moveMotifs.includes('missed-mate')) {
          hadBlew = true
        }
      }
      if (isLive && moveMotifs.includes('time-pressure')) {
        timePressureErrors++
      }
    })

    const pts = game.outcome === 'win' ? 1 : game.outcome === 'draw' ? 0.5 : 0
    if (hadWinning) {
      winningGames++
      convertedPoints += pts
      if (hadBlew) blewWinningGames++
    }
    if (hadTough) {
      toughGames++
      savedPoints += pts
    }
  }

  const n = entries.length
  const openingMean = mean(openingAccs)
  const endgameMean = mean(endgameAccs)

  const opening: SkillAxis = {
    key: 'opening',
    score: openingMean !== null ? clampScore(openingMean) : null,
    sampleSize: openingAccs.length,
  }

  const tactics: SkillAxis = {
    key: 'tactics',
    score: n > 0 ? clampScore(Math.max(5, 100 * Math.exp(-0.28 * (tacticalErrors / n)))) : null,
    sampleSize: n,
  }

  const endgame: SkillAxis = {
    key: 'endgame',
    score: endgameMean !== null ? clampScore(endgameMean) : null,
    sampleSize: endgameAccs.length,
  }

  const finishing: SkillAxis = {
    key: 'finishing',
    score:
      winningGames > 0
        ? clampScore(
            (convertedPoints / winningGames) * 100 - (blewWinningGames / winningGames) * 12,
          )
        : null,
    sampleSize: winningGames,
  }

  const behindMean = mean(behindAccs)
  const resilience: SkillAxis = {
    key: 'resilience',
    score:
      toughGames > 0 || behindMean !== null
        ? clampScore(
            (behindMean ?? 50) * 0.7 +
              Math.min(1, (toughGames > 0 ? savedPoints / toughGames : 0) * 2) * 30,
          )
        : null,
    sampleSize: toughGames,
  }

  const timeManagement: SkillAxis = {
    key: 'timeManagement',
    score:
      liveGames > 0
        ? clampScore(100 - (timeoutLosses / liveGames) * 60 - (timePressureErrors / liveGames) * 20)
        : null,
    sampleSize: liveGames,
  }

  const axes = [opening, tactics, endgame, finishing, resilience, timeManagement]
  const validScores = axes.map((a) => a.score).filter((s): s is number => s !== null)
  const overallMean = mean(validScores)

  return {
    axes,
    analyzedGames: n,
    overall: overallMean !== null ? Math.round(overallMean) : null,
  }
}

export interface WindowMetrics {
  games: number
  analyzedGames: number
  winRate: number | null
  accuracy: number | null
  hungPerGame: number | null
}

export interface FourteenDayComparison {
  recent: WindowMetrics
  previous: WindowMetrics
  winRateDelta: number | null
  accuracyDelta: number | null
  hungPerGameDelta: number | null
}

function summarizeWindow(
  games: readonly Game[],
  errorsByGameId: ReadonlyMap<string, GameErrors>,
): WindowMetrics {
  const n = games.length
  const winRate = n > 0 ? games.filter((g) => g.outcome === 'win').length / n : null
  const analyzed = games
    .map((g) => errorsByGameId.get(g.id))
    .filter((e): e is GameErrors => e !== undefined)
  const accValues = analyzed.map((e) => e.accuracy).filter((a): a is number => a !== null)
  const accuracy = mean(accValues)
  const hungTotal = analyzed.reduce((s, e) => s + (e.byMotif['hanging-piece'] ?? 0), 0)
  const hungPerGame = analyzed.length > 0 ? hungTotal / analyzed.length : null

  return {
    games: n,
    analyzedGames: analyzed.length,
    winRate,
    accuracy,
    hungPerGame,
  }
}

/**
 * Compares the last 14 days against the preceding 14 days:
 * accuracy change, hung pieces per game change, and win rate difference.
 */
export function compareFourteenDays(
  games: readonly Game[],
  errorsByGameId: ReadonlyMap<string, GameErrors>,
  now: number,
): FourteenDayComparison {
  const recentGames = games.filter((g) => g.endTime >= now - WINDOW_MS && g.endTime <= now)
  const previousGames = games.filter(
    (g) => g.endTime >= now - 2 * WINDOW_MS && g.endTime < now - WINDOW_MS,
  )

  const recent = summarizeWindow(recentGames, errorsByGameId)
  const previous = summarizeWindow(previousGames, errorsByGameId)

  return {
    recent,
    previous,
    winRateDelta:
      recent.winRate !== null && previous.winRate !== null
        ? (recent.winRate - previous.winRate) * 100
        : null,
    accuracyDelta:
      recent.accuracy !== null && previous.accuracy !== null
        ? recent.accuracy - previous.accuracy
        : null,
    hungPerGameDelta:
      recent.hungPerGame !== null && previous.hungPerGame !== null
        ? recent.hungPerGame - previous.hungPerGame
        : null,
  }
}
