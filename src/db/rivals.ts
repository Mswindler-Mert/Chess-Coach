import type { GameAnalysis } from '../core/analysis/types'
import type { Game } from '../core/games/model'
import { buildReplay } from '../core/games/replay'
import { diagnosePlayer, type DiagnosisEntry, type PlayerDiagnosis } from '../core/stats/diagnosis'
import { listGames } from './games'
import { db } from './schema'

export interface RivalsLocalData {
  games: Game[]
  analyses: Map<string, GameAnalysis>
  userDiagnosis: PlayerDiagnosis
}

/** Loads all synced games and analyses for rival head-to-head and Weakness Hunter setup. */
export async function loadRivalsData(username: string): Promise<RivalsLocalData> {
  const games = await listGames(username)
  const records = await db.analyses.bulkGet(games.map((g) => g.id))
  const analyses = new Map<string, GameAnalysis>()
  const diagEntries: DiagnosisEntry[] = []

  games.forEach((game, i) => {
    const rec = records[i]
    if (!rec || rec.moves.length === 0) return
    analyses.set(game.id, rec)
    let replay
    try {
      replay = buildReplay(game.pgn)
    } catch {
      replay = undefined
    }
    diagEntries.push({ game, analysis: rec, replay })
  })

  return {
    games,
    analyses,
    userDiagnosis: diagnosePlayer(diagEntries),
  }
}
