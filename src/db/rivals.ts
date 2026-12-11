import type { GameAnalysis } from '../core/analysis/types'
import type { Game } from '../core/games/model'
import { mergeGameDiagnoses, type PlayerDiagnosis } from '../core/stats/diagnosis'
import type { DiagnosisResolverItem } from '../core/stats/diagnosisPersistence'
import { forEachChunked, throwIfAborted } from '../core/util/chunked'
import { analysisStore } from './analysisStore'
import { resolveDiagnoses } from './diagnoses'
import { listGames } from './games'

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
  const records = await analysisStore.getMany(
    username,
    games.map((g) => g.id),
  )
  const analyses = new Map<string, GameAnalysis>()
  const diagItems: DiagnosisResolverItem[] = []

  await forEachChunked(
    games,
    (game, i) => {
      const rec = records[i]
      if (!rec || rec.moves.length === 0) return
      analyses.set(game.id, rec)
      diagItems.push({ game, analysis: rec })
    },
    { signal },
  )

  const diagParts = await resolveDiagnoses(diagItems, { signal })

  return {
    games,
    analyses,
    userDiagnosis: mergeGameDiagnoses(diagParts),
  }
}
