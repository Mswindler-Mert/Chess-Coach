import type { GameAnalysis } from '../core/analysis/types'
import type { Game } from '../core/games/model'
import { diagnosePlayer, type DiagnosisEntry, type PlayerDiagnosis } from '../core/stats/diagnosis'
import { forEachChunked, throwIfAborted } from '../core/util/chunked'
import { derived } from './derived'
import { listGames } from './games'
import { db } from './schema'

export interface RivalsLocalData {
  games: Game[]
  analyses: Map<string, GameAnalysis>
  userDiagnosis: PlayerDiagnosis
}

/** Loads all synced games and analyses for rival head-to-head and Weakness Hunter setup. */
export async function loadRivalsData(
  username: string,
  options?: { signal?: AbortSignal },
): Promise<RivalsLocalData> {
  const signal = options?.signal
  throwIfAborted(signal)
  const games = await listGames(username)
  throwIfAborted(signal)
  const records = await db.analyses.bulkGet(games.map((g) => g.id))
  const analyses = new Map<string, GameAnalysis>()
  const diagEntries: DiagnosisEntry[] = []

  await forEachChunked(
    games,
    (game, i) => {
      const rec = records[i]
      if (!rec || rec.moves.length === 0) return
      analyses.set(game.id, rec)
      const replay = derived.replayOf(game) ?? undefined
      diagEntries.push({ game, analysis: rec, replay })
    },
    { signal },
  )

  return {
    games,
    analyses,
    userDiagnosis: diagnosePlayer(diagEntries),
  }
}
