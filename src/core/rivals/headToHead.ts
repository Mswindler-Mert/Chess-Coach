import { gameAccuracy } from '../analysis/accuracy'
import { tagGame, type Motif } from '../analysis/motifs'
import type { GameAnalysis, MoveClass } from '../analysis/types'
import { opponentOf, type Color, type Game } from '../games/model'
import { buildReplay, type Replay } from '../games/replay'
import { diagnosePlayer, type DiagnosisEntry, type PlayerDiagnosis } from '../stats/diagnosis'

export interface ColorRecord {
  games: number
  wins: number
  draws: number
  losses: number
  winRate: number
}

export interface RivalSummary {
  /** Lowercase opponent username key. */
  key: string
  /** Display username from the most recent game. */
  username: string
  latestRating: number
  games: number
  wins: number
  draws: number
  losses: number
  winRate: number
  lastPlayed: number
  asWhite: ColorRecord
  asBlack: ColorRecord
}

export interface CriticalMomentAgainstRival {
  gameId: string
  ply: number
  moveNumber: number
  san: string
  loss: number
  endTime: number
  color: Color
}

export interface HeadToHeadReport extends RivalSummary {
  analyzedGames: number
  /** Mean accuracy of the user in analysed head-to-head games; null when unavailable. */
  myAccuracy: number | null
  /** Mean accuracy of the rival in analysed head-to-head games; null when unavailable. */
  rivalAccuracy: number | null
  diagnosis: PlayerDiagnosis
  topMotifs: { motif: Motif; count: number }[]
  criticalMoments: CriticalMomentAgainstRival[]
}

const SERIOUS: readonly MoveClass[] = ['mistake', 'blunder']

function emptyRecord(): ColorRecord {
  return { games: 0, wins: 0, draws: 0, losses: 0, winRate: 0 }
}

function addOutcome(rec: ColorRecord, outcome: Game['outcome']): void {
  rec.games++
  if (outcome === 'win') rec.wins++
  else if (outcome === 'draw') rec.draws++
  else rec.losses++
  rec.winRate = rec.games > 0 ? rec.wins / rec.games : 0
}

/**
 * Aggregates opponents the user has played at least `minGames` times,
 * sorted by most games played, then most recent game.
 */
export function listFrequentRivals(games: readonly Game[], minGames = 2): RivalSummary[] {
  const map = new Map<string, RivalSummary>()

  for (const game of games) {
    const opp = opponentOf(game)
    const key = opp.username.trim().toLowerCase()
    if (!key) continue

    let item = map.get(key)
    if (!item) {
      item = {
        key,
        username: opp.username,
        latestRating: opp.rating,
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        winRate: 0,
        lastPlayed: game.endTime,
        asWhite: emptyRecord(),
        asBlack: emptyRecord(),
      }
      map.set(key, item)
    }

    if (game.endTime >= item.lastPlayed) {
      item.lastPlayed = game.endTime
      item.username = opp.username
      item.latestRating = opp.rating
    }

    item.games++
    if (game.outcome === 'win') item.wins++
    else if (game.outcome === 'draw') item.draws++
    else item.losses++
    item.winRate = item.wins / item.games

    addOutcome(game.userColor === 'white' ? item.asWhite : item.asBlack, game.outcome)
  }

  return [...map.values()]
    .filter((r) => r.games >= minGames)
    .sort((a, b) => b.games - a.games || b.lastPlayed - a.lastPlayed)
}

/**
 * Builds a complete head-to-head breakdown against one specific opponent,
 * isolating the user's own blunders, hung pieces, collapse phases, and motifs in those games.
 */
export function analyzeHeadToHead(
  rivalUsername: string,
  games: readonly Game[],
  analyses: ReadonlyMap<string, GameAnalysis>,
): HeadToHeadReport | null {
  const targetKey = rivalUsername.trim().toLowerCase()
  if (!targetKey) return null

  const matched = games.filter((g) => opponentOf(g).username.trim().toLowerCase() === targetKey)
  if (matched.length === 0) return null

  const summary = listFrequentRivals(matched, 1)[0]
  if (!summary) return null

  const diagEntries: DiagnosisEntry[] = []
  const motifCounts = new Map<Motif, number>()
  const moments: CriticalMomentAgainstRival[] = []
  const myAccs: number[] = []
  const rivalAccs: number[] = []

  for (const game of matched) {
    const analysis = analyses.get(game.id)
    if (!analysis || analysis.moves.length === 0) continue

    const acc = gameAccuracy(analysis)
    const oppColor: Color = game.userColor === 'white' ? 'black' : 'white'
    if (acc[game.userColor] !== null) myAccs.push(acc[game.userColor] as number)
    if (acc[oppColor] !== null) rivalAccs.push(acc[oppColor] as number)

    let replay: Replay | undefined
    let motifs: Motif[][] = []
    try {
      replay = buildReplay(game.pgn)
      motifs = tagGame(game, replay, analysis)
    } catch {
      replay = undefined
    }

    diagEntries.push({ game, analysis, replay })

    analysis.moves.forEach((move, idx) => {
      if (move.color !== game.userColor || !SERIOUS.includes(move.moveClass)) return
      for (const m of motifs[idx] ?? []) {
        motifCounts.set(m, (motifCounts.get(m) ?? 0) + 1)
      }
      if (move.moveClass === 'blunder' || move.loss >= 20) {
        moments.push({
          gameId: game.id,
          ply: move.ply,
          moveNumber: Math.ceil(move.ply / 2),
          san: move.san,
          loss: move.loss,
          endTime: game.endTime,
          color: game.userColor,
        })
      }
    })
  }

  const topMotifs = [...motifCounts.entries()]
    .map(([motif, count]) => ({ motif, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)

  const criticalMoments = moments
    .sort((a, b) => b.loss - a.loss || b.endTime - a.endTime)
    .slice(0, 5)

  const mean = (list: number[]) =>
    list.length > 0 ? list.reduce((s, v) => s + v, 0) / list.length : null

  return {
    ...summary,
    analyzedGames: diagEntries.length,
    myAccuracy: mean(myAccs),
    rivalAccuracy: mean(rivalAccs),
    diagnosis: diagnosePlayer(diagEntries),
    topMotifs,
    criticalMoments,
  }
}
