import { tagGame } from '../core/analysis/motifs'
import { applyGameFilter, type GameFilter } from '../core/games/filter'
import { buildReplay, type Replay } from '../core/games/replay'
import type { Game } from '../core/games/model'
import { userErrors, type GameErrors } from '../core/stats/dashboard'
import { diagnosePlayer, type DiagnosisEntry, type PlayerDiagnosis } from '../core/stats/diagnosis'
import {
  compareFourteenDays,
  computeSkillRadar,
  type FourteenDayComparison,
  type SkillGameInput,
  type SkillRadarReport,
} from '../core/stats/skills'
import { getGameFilter, listGames } from './games'
import { db } from './schema'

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
}

const DAY_MS = 24 * 60 * 60 * 1000

export async function loadDashboard(username: string, now: number): Promise<DashboardData> {
  const [all, filter] = await Promise.all([listGames(username), getGameFilter()])
  const games = applyGameFilter(all, filter, now)
  const tempo28d = all.filter(
    (g) => filter.timeClasses.includes(g.timeClass) && g.endTime >= now - 28 * DAY_MS,
  )
  const neededMap = new Map<string, Game>()
  for (const g of games) neededMap.set(g.id, g)
  for (const g of tempo28d) neededMap.set(g.id, g)
  const neededGames = [...neededMap.values()]

  const analyses = await db.analyses.bulkGet(neededGames.map((g) => g.id))
  const filteredSet = new Set(games.map((g) => g.id))
  const errors: GameErrors[] = []
  const errorsById = new Map<string, GameErrors>()
  const diagEntries: DiagnosisEntry[] = []
  const skillInputs: SkillGameInput[] = []

  neededGames.forEach((game, i) => {
    const analysis = analyses[i]
    if (!analysis || analysis.moves.length === 0) return
    let replay: Replay | undefined
    let motifs: ReturnType<typeof tagGame> = []
    try {
      replay = buildReplay(game.pgn)
      motifs = tagGame(game, replay, analysis)
    } catch {
      // Unreadable PGN: count the errors without motifs.
    }
    const err = userErrors(game, analysis, motifs)
    errorsById.set(game.id, err)
    if (filteredSet.has(game.id)) {
      errors.push(err)
      diagEntries.push({ game, analysis, replay })
      skillInputs.push({ game, analysis, motifs })
    }
  })

  return {
    filter,
    games,
    errors,
    diagnosis: diagnosePlayer(diagEntries),
    skills: computeSkillRadar(skillInputs),
    fourteenDays: compareFourteenDays(tempo28d, errorsById, now),
  }
}
