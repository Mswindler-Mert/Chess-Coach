import { applyGameFilter, type GameFilter } from '../core/games/filter'
import type { Game } from '../core/games/model'
import { userErrors, type GameErrors } from '../core/stats/dashboard'
import { mergeGameDiagnoses, type PlayerDiagnosis } from '../core/stats/diagnosis'
import type { DiagnosisResolverItem } from '../core/stats/diagnosisPersistence'
import { compareWithPeers, type PeerComparison, type PeerGameInput } from '../core/stats/peers'
import {
  compareFourteenDays,
  computeSkillRadar,
  type FourteenDayComparison,
  type SkillGameInput,
  type SkillRadarReport,
} from '../core/stats/skills'
import { forEachChunked, throwIfAborted } from '../core/util/chunked'
import { analysisStore } from './analysisStore'
import { derived } from './derived'
import { resolveDiagnoses } from './diagnoses'
import { getGameFilter, listGames } from './games'
import { analysedItems, resolveTraining } from './training'

export interface DashboardData {
  filter: GameFilter
  /** Games matching the shared filter (tempos + date range), newest first. */
  games: Game[]
  /** The analysed ones among them, reduced to the user's errors. */
  errors: GameErrors[]
  /** Personal diagnosis: most hung pieces, collapse move range, and nemesis opening replies. */
  diagnosis: PlayerDiagnosis
  /** Aimchess-style 6-axis skill radar across analysed games in the filter. */
  skills: SkillRadarReport
  /** Last 14 days vs previous 14 days comparison (same tempo filter). */
  fourteenDays: FourteenDayComparison
  /** User vs similarly rated opponents across the analysed games in the shared filter. */
  peers: PeerComparison
}

const DAY_MS = 24 * 60 * 60 * 1000

export async function loadDashboard(
  username: string,
  now: number,
  options?: { signal?: AbortSignal },
): Promise<DashboardData> {
  const signal = options?.signal
  throwIfAborted(signal)
  const [all, filter] = await Promise.all([listGames(username), getGameFilter()])
  throwIfAborted(signal)
  const games = applyGameFilter(all, filter, now)
  const tempo28d = all.filter(
    (g) => filter.timeClasses.includes(g.timeClass) && g.endTime >= now - 28 * DAY_MS,
  )
  const neededMap = new Map<string, Game>()
  for (const g of games) neededMap.set(g.id, g)
  for (const g of tempo28d) neededMap.set(g.id, g)
  const neededGames = [...neededMap.values()]

  const analyses = await analysisStore.getMany(
    username,
    neededGames.map((g) => g.id),
  )
  // Stored motifs only; missing ones are computed in memory below, never the drills (P7).
  await resolveTraining(analysedItems(neededGames, analyses), { signal, mode: 'read-only' })
  const filteredSet = new Set(games.map((g) => g.id))
  const errors: GameErrors[] = []
  const errorsById = new Map<string, GameErrors>()
  const diagItems: DiagnosisResolverItem[] = []
  const skillInputs: SkillGameInput[] = []
  const peerInputs: PeerGameInput[] = []

  await forEachChunked(
    neededGames,
    (game, i) => {
      const analysis = analyses[i]
      if (!analysis || analysis.moves.length === 0) return
      const motifs = derived.motifsOf(game, analysis)
      const err = userErrors(game, analysis, motifs)
      errorsById.set(game.id, err)
      if (filteredSet.has(game.id)) {
        errors.push(err)
        diagItems.push({ game, analysis })
        skillInputs.push({ game, analysis, motifs })
        peerInputs.push({
          userColor: game.userColor,
          analysis,
          motifs,
          accuracy: derived.accuracyOf(analysis),
        })
      }
    },
    { signal },
  )

  const diagParts = await resolveDiagnoses(diagItems, { signal })

  return {
    filter,
    games,
    errors,
    diagnosis: mergeGameDiagnoses(diagParts),
    skills: computeSkillRadar(skillInputs),
    fourteenDays: compareFourteenDays(tempo28d, errorsById, now),
    peers: compareWithPeers(peerInputs),
  }
}
