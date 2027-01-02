/** Exercises a day for the daily goal (puzzles, hanging-piece drills and endgame attempts). */
export const DAILY_GOAL = 10
/** How many items of each kind the daily plan suggests. */
export const PLAN_PUZZLES = 5
export const PLAN_DRILLS = 3
export const PLAN_MATES = 3
/** Activity older than this is dropped from the log. */
export const LOG_DAYS = 400

/** Exercises done per local calendar day, keyed "YYYY-MM-DD". */
export type ActivityLog = Record<string, number>

/** The local calendar day of `date` as "YYYY-MM-DD". */
export function dayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** The log with one more exercise today; days older than `LOG_DAYS` are dropped. */
export function addActivity(log: ActivityLog, today: Date, count = 1): ActivityLog {
  const cutoff = dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - LOG_DAYS))
  const next: ActivityLog = {}
  for (const [day, n] of Object.entries(log)) if (day >= cutoff) next[day] = n
  const key = dayKey(today)
  next[key] = (next[key] ?? 0) + count
  return next
}

/** One missed day in this many keeps the streak alive. */
export const REST_EVERY = 7

export interface Streak {
  /** Active days in the running streak; a rest day keeps it alive but is not counted. */
  current: number
  /** The longest run in the log. */
  best: number
  /** Exercises done today. */
  today: number
  /** Yesterday was missed and used as the rest day. */
  rested: boolean
}

/** "YYYY-MM-DD" as a day number, so that days can be subtracted. */
const dayIndex = (key: string): number => Date.parse(`${key}T00:00:00Z`) / 86_400_000

export function streakOf(log: ActivityLog, today: Date): Streak {
  const now = dayIndex(dayKey(today))
  const days = Object.keys(log)
    .filter((d) => (log[d] ?? 0) > 0)
    .map(dayIndex)
    .filter((d) => d <= now)
    .sort((a, b) => a - b)
  let best = 0
  let run = 0
  let sinceRest = 0
  let prev: number | null = null
  let lastRest: number | null = null
  // A single missed day is bridged when the last rest day is at least a week back.
  const canRest = (missed: number) => lastRest === null || missed - lastRest >= REST_EVERY
  for (const day of days) {
    if (prev !== null && day - prev === 1) {
      run++
      sinceRest++
    } else if (prev !== null && day - prev === 2) {
      // If the previous rest day is too recent, drop it from the streak instead of resetting to 1.
      run = canRest(prev + 1) ? run + 1 : sinceRest + 1
      sinceRest = 1
      lastRest = prev + 1
    } else {
      run = 1
      sinceRest = 1
      lastRest = null
    }
    best = Math.max(best, run)
    prev = day
  }
  // Today is still open: yesterday's streak holds, and so does one that needs a rest day.
  const gap = prev === null ? Infinity : now - prev
  const resting = gap === 2
  let current = 0
  if (gap <= 1) current = run
  else if (resting) current = canRest(now - 1) ? run : sinceRest
  return {
    current,
    best,
    today: log[dayKey(today)] ?? 0,
    rested: resting || (gap === 0 && lastRest === now - 1),
  }
}

export type PlanItem =
  | { kind: 'puzzles'; count: number; due: number }
  | { kind: 'hanging'; count: number; due: number }
  | { kind: 'mates'; count: number; due: number }
  | { kind: 'endgame'; lessonId: string }
  | { kind: 'review'; gameId: string; ply: number | null }

export interface PlanInput {
  puzzles: { due: number; fresh: number }
  drills: { due: number; fresh: number }
  /** Mate-pattern positions (left out when not given). */
  mates?: { due: number; fresh: number }
  /** First curriculum lesson not solved yet, if any. */
  nextLesson: string | null
  /** The newest analysed game and its first key moment (ply), if any. */
  lastGame: { gameId: string; ply: number | null } | null
}

/**
 * Today's plan, in order: due reviews first (puzzles, hanging-piece drills, mate patterns), one endgame
 * lesson, and a look at the latest game. Kinds with nothing to do are left out.
 */
export function buildDailyPlan(input: PlanInput): PlanItem[] {
  const items: PlanItem[] = []
  const take = (q: { due: number; fresh: number }, max: number) => Math.min(max, q.due + q.fresh)
  const puzzles = take(input.puzzles, PLAN_PUZZLES)
  if (puzzles > 0) items.push({ kind: 'puzzles', count: puzzles, due: input.puzzles.due })
  const drills = take(input.drills, PLAN_DRILLS)
  if (drills > 0) items.push({ kind: 'hanging', count: drills, due: input.drills.due })
  const mates = input.mates ? take(input.mates, PLAN_MATES) : 0
  if (mates > 0 && input.mates) items.push({ kind: 'mates', count: mates, due: input.mates.due })
  if (input.nextLesson) items.push({ kind: 'endgame', lessonId: input.nextLesson })
  if (input.lastGame) items.push({ kind: 'review', ...input.lastGame })
  return items
}

/**
 * The user's own puzzles are still being made from their games. Until the first one is ready, a
 * puzzle from the pack fills the wait.
 */
export function needsWarmup(plan: readonly PlanItem[], preparing: boolean): boolean {
  return preparing && !plan.some((item) => item.kind === 'puzzles')
}

export type DailyCategory = 'puzzles' | 'openings' | 'sparring'

export type DailyCounts = Record<DailyCategory, number>
export type DailyBreakdownLog = Record<string, DailyCounts>

export const DAILY_CATEGORY_GOALS: DailyCounts = {
  puzzles: 5,
  openings: 1,
  sparring: 1,
}

const emptyCounts = (): DailyCounts => ({ puzzles: 0, openings: 0, sparring: 0 })

/** Records one completed exercise in a specific daily category, pruning old days. */
export function addCategoryActivity(
  log: DailyBreakdownLog,
  today: Date,
  category: DailyCategory,
  count = 1,
): DailyBreakdownLog {
  const cutoff = dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - LOG_DAYS))
  const next: DailyBreakdownLog = {}
  for (const [day, entry] of Object.entries(log)) {
    if (day >= cutoff && entry) next[day] = { ...entry }
  }
  const key = dayKey(today)
  const cur = next[key] ?? emptyCounts()
  cur[category] = (cur[category] ?? 0) + count
  next[key] = cur
  return next
}

export interface DailyProgressSummary {
  counts: DailyCounts
  goals: DailyCounts
  /** Overall share across puzzles + openings + sparring (0–1, each category capped at its goal). */
  share: number
  allDone: boolean
}

export function todayCategoryProgress(
  log: DailyBreakdownLog,
  today: Date,
  goals: DailyCounts = DAILY_CATEGORY_GOALS,
): DailyProgressSummary {
  const counts = log[dayKey(today)] ?? emptyCounts()
  const totalGoal = goals.puzzles + goals.openings + goals.sparring
  const cappedDone =
    Math.min(counts.puzzles, goals.puzzles) +
    Math.min(counts.openings, goals.openings) +
    Math.min(counts.sparring, goals.sparring)
  const share = totalGoal > 0 ? Math.min(1, cappedDone / totalGoal) : 0
  return {
    counts,
    goals,
    share,
    allDone:
      counts.puzzles >= goals.puzzles &&
      counts.openings >= goals.openings &&
      counts.sparring >= goals.sparring,
  }
}
