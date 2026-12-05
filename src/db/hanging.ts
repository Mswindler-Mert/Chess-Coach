import { tagGame, type Motif } from '../core/analysis/motifs'
import type { GameAnalysis } from '../core/analysis/types'
import { applyGameFilter } from '../core/games/filter'
import type { Game } from '../core/games/model'
import { buildReplay, type Replay } from '../core/games/replay'
import { generateReflexQuestions, type ReflexQuestion } from '../core/training/blunderHunter'
import { generateHangingDrills, type HangingDrill } from '../core/training/hangingDrills'
import { getGameFilter, listGames } from './games'
import { db } from './schema'

interface AnalysedGameBundle {
  game: Game
  replay: Replay
  analysis: GameAnalysis
  motifs: Motif[][]
}

async function loadAnalysedBundles(username: string, now: number): Promise<AnalysedGameBundle[]> {
  const [all, filter] = await Promise.all([listGames(username), getGameFilter()])
  const games = applyGameFilter(all, filter, now)
  const analyses = await db.analyses.bulkGet(games.map((g) => g.id))
  const bundles: AnalysedGameBundle[] = []
  games.forEach((game, i) => {
    const analysis = analyses[i]
    if (!analysis) return
    try {
      const replay = buildReplay(game.pgn)
      bundles.push({ game, replay, analysis, motifs: tagGame(game, replay, analysis) })
    } catch {
      // Unreadable PGN: skip this game.
    }
  })
  return bundles
}

/** Hanging-piece drills from the analysed games in the shared filter (tempos + date range). */
export async function loadHangingDrills(username: string, now: number): Promise<HangingDrill[]> {
  const bundles = await loadAnalysedBundles(username, now)
  return bundles.flatMap((b) => generateHangingDrills(b.game, b.replay, b.analysis, b.motifs))
}

/** 2-choice reflex questions ("Boşa Koyma Avcısı") from the user's analysed mistakes & blunders. */
export async function loadReflexQuestions(
  username: string,
  now: number,
): Promise<ReflexQuestion[]> {
  const bundles = await loadAnalysedBundles(username, now)
  return bundles.flatMap((b) => generateReflexQuestions(b.game, b.replay, b.analysis, b.motifs))
}

export interface ReflexBestRecord {
  bestScore: number
  bestStreak: number
}

function reflexKey(username: string): string {
  return `reflexBest:${username}`
}

export async function getReflexBest(username: string): Promise<ReflexBestRecord> {
  const row = await db.settings.get(reflexKey(username))
  if (!row || typeof row.value !== 'object' || row.value === null) {
    return { bestScore: 0, bestStreak: 0 }
  }
  const val = row.value as Partial<ReflexBestRecord>
  return {
    bestScore: typeof val.bestScore === 'number' && val.bestScore > 0 ? val.bestScore : 0,
    bestStreak: typeof val.bestStreak === 'number' && val.bestStreak > 0 ? val.bestStreak : 0,
  }
}

export async function saveReflexBest(username: string, best: ReflexBestRecord): Promise<void> {
  await db.settings.put({ key: reflexKey(username), value: best })
}
