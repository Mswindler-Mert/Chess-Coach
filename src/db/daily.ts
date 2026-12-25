import { keyMoments } from '../core/analysis/review'
import { CURRICULUM } from '../core/endgames/curriculum'
import { applyGameFilter, type GameFilter } from '../core/games/filter'
import {
  addActivity,
  addCategoryActivity,
  buildDailyPlan,
  streakOf,
  todayCategoryProgress,
  type ActivityLog,
  type DailyBreakdownLog,
  type DailyCategory,
  type DailyProgressSummary,
  type PlanItem,
  type Streak,
} from '../core/training/daily'
import type { HangingDrill } from '../core/training/hangingDrills'
import type { ErrorPattern } from '../core/training/errorPatterns'
import { planPuzzles } from '../core/training/leitner'
import { MATE_PUZZLES, planMateQueue } from '../core/training/matePatterns'
import type { Puzzle } from '../core/training/puzzles'
import { forEachChunked, throwIfAborted } from '../core/util/chunked'
import { analysisStore } from './analysisStore'
import { broadcast } from './crossTab'
import { derived } from './derived'
import { getEndgameProgress } from './endgames'
import { loadErrorPatterns } from './errorPatterns'
import { getGameFilter, listGames } from './games'
import { listPuzzleProgress } from './puzzles'
import { db } from './schema'
import type { TrainingResolveMode } from '../core/training/trainingPersistence'
import { analysedItems, resolveTraining } from './training'

const LOG_KEY = 'activityLog'
export const BREAKDOWN_KEY = 'dailyBreakdown'

export async function getActivityLog(): Promise<ActivityLog> {
  const record = await db.settings.get(LOG_KEY)
  return record?.value && typeof record.value === 'object' ? (record.value as ActivityLog) : {}
}

export async function getDailyBreakdown(): Promise<DailyBreakdownLog> {
  const record = await db.settings.get(BREAKDOWN_KEY)
  return record?.value && typeof record.value === 'object'
    ? (record.value as DailyBreakdownLog)
    : {}
}

/** Counts one finished exercise (puzzle, hanging-piece drill, endgame attempt) for today. */
export async function recordActivity(): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const log = await getActivityLog()
    await db.settings.put({ key: LOG_KEY, value: addActivity(log, new Date()) })
  })
  broadcast({ type: 'progress-changed' })
}

/** Counts one finished exercise toward both the daily total and its category goal (puzzles / openings / sparring). */
export async function recordCategoryActivity(category: DailyCategory): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const now = new Date()
    const [log, breakdown] = await Promise.all([getActivityLog(), getDailyBreakdown()])
    await db.settings.put({ key: LOG_KEY, value: addActivity(log, now) })
    await db.settings.put({
      key: BREAKDOWN_KEY,
      value: addCategoryActivity(breakdown, now, category),
    })
  })
  broadcast({ type: 'progress-changed' })
}

export interface DailyData {
  plan: PlanItem[]
  streak: Streak
  breakdown: DailyProgressSummary
  /** Mistakes the user keeps repeating, most frequent first (empty in read-only mode). */
  patterns: ErrorPattern[]
}

export type DailyProgress = Pick<DailyData, 'streak' | 'breakdown'>

/** Streak and today's category progress only: two settings reads, no game data. */
export async function loadDailyProgress(now: number): Promise<DailyProgress> {
  const [log, breakdown] = await Promise.all([getActivityLog(), getDailyBreakdown()])
  return {
    streak: streakOf(log, new Date(now)),
    breakdown: todayCategoryProgress(breakdown, new Date(now)),
  }
}

/**
 * Today's plan from the analysed games in the shared filter. Each game is replayed once and
 * feeds both the puzzles and the hanging-piece drills.
 */
export async function loadDailyPlan(
  username: string,
  now: number,
  /** The filter on screen, when the caller has it; otherwise the saved one. */
  shownFilter?: GameFilter,
  options?: {
    signal?: AbortSignal
    /**
     * `read-only`: only games whose training data is stored or already in memory are counted;
     * nothing is computed (for the sidebar badges, so they never compete with the page).
     */
    mode?: TrainingResolveMode
  },
): Promise<DailyData> {
  const signal = options?.signal
  throwIfAborted(signal)
  const [all, filter, progress, endgames, log, breakdown] = await Promise.all([
    listGames(username),
    shownFilter ?? getGameFilter(),
    listPuzzleProgress(username),
    getEndgameProgress(),
    getActivityLog(),
    getDailyBreakdown(),
  ])
  throwIfAborted(signal)
  const games = applyGameFilter(all, filter, now)
  const analyses = await analysisStore.getMany(
    username,
    games.map((g) => g.id),
  )
  const mode = options?.mode ?? 'full'
  await resolveTraining(analysedItems(games, analyses), { signal, mode })
  const puzzles: Puzzle[] = []
  const drills: HangingDrill[] = []
  let lastGame: { gameId: string; ply: number | null } | null = null
  await forEachChunked(
    games,
    (game, i) => {
      const analysis = analyses[i]
      // Analysed games always had a readable PGN (the runner skips unreadable ones), so no
      // replay check here: that would rebuild every replay on a cold start.
      if (!analysis) return
      if (mode === 'read-only' && !derived.hasTraining(game, analysis)) return
      puzzles.push(...derived.puzzlesOf(game, analysis))
      drills.push(...derived.drillsOf(game, analysis))
      // `games` is newest first, so the first analysed one is the latest game.
      lastGame ??= {
        gameId: game.id,
        ply: keyMoments(analysis.moves, game.userColor)[0]?.ply ?? null,
      }
    },
    { signal },
  )
  const p = planPuzzles(puzzles, progress, now)
  const d = planPuzzles(drills, progress, now)
  const m = planMateQueue(MATE_PUZZLES, 'all', progress, now)
  const nextLesson = CURRICULUM.find((l) => !endgames[l.id]?.solved)?.id ?? null
  const patterns = mode === 'full' ? await loadErrorPatterns(puzzles, now, { signal }) : []
  return {
    plan: buildDailyPlan({
      puzzles: { due: p.due, fresh: p.fresh },
      drills: { due: d.due, fresh: d.fresh },
      mates: { due: m.due, fresh: m.fresh },
      nextLesson,
      lastGame,
    }),
    streak: streakOf(log, new Date(now)),
    breakdown: todayCategoryProgress(breakdown, new Date(now)),
    patterns,
  }
}
