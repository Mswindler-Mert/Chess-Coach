import type { GameAnalysis } from '../analysis/types'
import { MAX_RATING, MIN_RATING, type PackStats } from '../pack/session'
import { mergeKidProgress, readKidProgress, type KidProgress } from '../kids/progress'
import { mergeVisits, readVisit, type Visit } from '../kids/visits'
import type { ActivityLog, DailyBreakdownLog, DailyCounts } from '../training/daily'
import type { PuzzleProgress } from '../training/leitner'
import { VISION_MODES, type VisionMode } from '../training/vision'

export const BACKUP_FORMAT = 'chess-coach-backup'
/**
 * Version 2 added everything in `PracticeProgress`, version 3 the progress of the kids mode, version 4
 * how its visits went. Older files are still read.
 */
export const BACKUP_VERSION = 4

/** One stored analysis, as in the database. */
export interface BackupAnalysis extends GameAnalysis {
  gameId: string
  username: string
  analyzedAt: number
  engine: string
  depth: number
  version: number
}

export interface EndgameProgress {
  attempts: number
  solved: boolean
  /** Fewest user moves in a successful attempt. */
  bestMoves: number | null
}

/** Best result in the reflex game. */
export interface ReflexBest {
  bestScore: number
  bestStreak: number
}

/** Finished lesson lines, records and the daily goal's categories (since version 2). */
export interface PracticeProgress {
  openingProgress: Record<string, boolean>
  tacticProgress: Record<string, boolean>
  /** Finished lines of the video lessons. */
  lessonProgress: Record<string, boolean>
  visionBest: Partial<Record<VisionMode, number>>
  /** By username. */
  reflexBest: Record<string, ReflexBest>
  dailyBreakdown: DailyBreakdownLog
  /** Puzzle pack rating and counters, by username. */
  packStats: Record<string, PackStats>
  /** The same for endgame puzzles, which have their own rating and level. */
  endgameStats: Record<string, PackStats>
  /** Opening lines played from memory without a mistake or a hint. */
  openingKnown: Record<string, boolean>
}

/**
 * Everything that is expensive to rebuild: analyses and training progress. Games are left out
 * (they are fetched again from Chess.com), and so are device preferences (filters, depth, language).
 */
export interface Backup extends PracticeProgress {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  exportedAt: number
  /** Users whose data is inside, so the importing device knows whose games to fetch. */
  usernames: string[]
  analyses: BackupAnalysis[]
  puzzleProgress: PuzzleProgress[]
  endgameProgress: Record<string, EndgameProgress>
  activityLog: ActivityLog
  /** Kids mode, one record per stop (since version 3). */
  kidProgress: KidProgress[]
  /** Kids mode, one record per visit (since version 4). */
  kidVisits: Visit[]
}

export type BackupCheck =
  { ok: true; backup: Backup } | { ok: false; error: 'not-json' | 'format' | 'version' | 'shape' }

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function isAnalysis(v: unknown): v is BackupAnalysis {
  return (
    isObject(v) &&
    typeof v.gameId === 'string' &&
    typeof v.username === 'string' &&
    typeof v.analyzedAt === 'number' &&
    Array.isArray(v.positions) &&
    Array.isArray(v.moves) &&
    v.positions.length === v.moves.length + 1 &&
    isObject(v.summary)
  )
}

function isProgress(v: unknown): v is PuzzleProgress {
  return (
    isObject(v) &&
    typeof v.puzzleId === 'string' &&
    typeof v.username === 'string' &&
    typeof v.box === 'number' &&
    typeof v.dueAt === 'number' &&
    typeof v.lastAttemptAt === 'number'
  )
}

/** Keys that must never be copied into a plain object from untrusted data. */
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/** Own entries of an untrusted record, without prototype-related keys. */
function safeEntries<T>(record: Record<string, T>): [string, T][] {
  return Object.entries(record).filter(([key]) => !UNSAFE_KEYS.has(key))
}

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0

export function isEndgameProgress(v: unknown): v is EndgameProgress {
  return (
    isObject(v) &&
    isCount(v.attempts) &&
    typeof v.solved === 'boolean' &&
    (v.bestMoves === null || isCount(v.bestMoves))
  )
}

export function isPackStats(v: unknown): v is PackStats {
  return (
    isObject(v) &&
    isCount(v.rating) &&
    v.rating >= MIN_RATING &&
    v.rating <= MAX_RATING &&
    isCount(v.solved) &&
    isCount(v.attempts) &&
    v.solved <= v.attempts &&
    isCount(v.streak) &&
    isCount(v.best) &&
    v.best >= v.streak
  )
}

/** Copies the safe entries that pass `check` into a prototype-free object. */
function cleanRecord<T>(record: Record<string, unknown>, check: (v: unknown) => v is T) {
  const out: Record<string, T> = Object.create(null) as Record<string, T>
  for (const [key, value] of safeEntries(record)) {
    if (!check(value)) return null
    out[key] = value
  }
  return out
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean'
const isScore = (v: unknown): v is number => isFiniteNumber(v) && v >= 0

const isReflexBest = (v: unknown): v is ReflexBest =>
  isObject(v) && isScore(v.bestScore) && isScore(v.bestStreak)

/** A category may be missing (0), but not be something else than a count. */
const isDailyCounts = (v: unknown): v is Partial<DailyCounts> =>
  isObject(v) && [v.puzzles, v.openings, v.sparring].every((n) => n === undefined || isCount(n))

/** Reads the version 2 part of a backup file. Null when any of it is damaged. */
function readPractice(data: Record<string, unknown>): PracticeProgress | null {
  const read = <T>(value: unknown, check: (v: unknown) => v is T) =>
    isObject(value) ? cleanRecord(value, check) : null
  const openingProgress = read(data.openingProgress, isBoolean)
  const tacticProgress = read(data.tacticProgress, isBoolean)
  const lessonProgress = read(data.lessonProgress, isBoolean)
  const visionBest = read(data.visionBest, isScore)
  const reflexBest = read(data.reflexBest, isReflexBest)
  const days = read(data.dailyBreakdown, isDailyCounts)
  // Added after version 2 shipped: missing in older files, which then read as empty.
  const packStats = read(data.packStats === undefined ? {} : data.packStats, isPackStats)
  const endgameStats = read(data.endgameStats === undefined ? {} : data.endgameStats, isPackStats)
  const openingKnown = read(data.openingKnown === undefined ? {} : data.openingKnown, isBoolean)
  if (
    !openingProgress ||
    !tacticProgress ||
    !lessonProgress ||
    !visionBest ||
    !reflexBest ||
    !days ||
    !packStats ||
    !endgameStats ||
    !openingKnown
  ) {
    return null
  }
  return {
    openingProgress,
    tacticProgress,
    lessonProgress,
    visionBest: mergeVisionBest({}, visionBest),
    reflexBest,
    dailyBreakdown: mergeDailyBreakdown({}, days),
    packStats,
    endgameStats,
    openingKnown,
  }
}

const NO_PRACTICE: Record<keyof PracticeProgress, object> = {
  openingProgress: {},
  tacticProgress: {},
  lessonProgress: {},
  visionBest: {},
  reflexBest: {},
  dailyBreakdown: {},
  packStats: {},
  endgameStats: {},
  openingKnown: {},
}

/** Reads the kids' stops; null when any record is damaged. A stop listed twice is combined. */
function readKids(value: unknown): KidProgress[] | null {
  if (!Array.isArray(value)) return null
  const stops = new Map<string, KidProgress>()
  for (const entry of value) {
    const record = readKidProgress(entry)
    if (!record) return null
    const known = stops.get(record.stopId)
    stops.set(record.stopId, known ? mergeKidProgress(known, record) : record)
  }
  return [...stops.values()]
}

/** Reads the kids' visits; null when any record is damaged. */
function readVisits(value: unknown): Visit[] | null {
  if (!Array.isArray(value)) return null
  const visits = value.map(readVisit)
  return visits.every((v) => v !== null) ? mergeVisits([], visits) : null
}

/** Parses and checks a backup file's text. Nothing is trusted until this passes. */
export function readBackup(text: string): BackupCheck {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { ok: false, error: 'not-json' }
  }
  if (!isObject(data) || data.format !== BACKUP_FORMAT) return { ok: false, error: 'format' }
  const { version } = data
  if (version !== 1 && version !== 2 && version !== 3 && version !== BACKUP_VERSION) {
    return { ok: false, error: 'version' }
  }
  const { analyses, puzzleProgress, endgameProgress, activityLog, usernames } = data
  if (
    !Array.isArray(analyses) ||
    !analyses.every(isAnalysis) ||
    !Array.isArray(puzzleProgress) ||
    !puzzleProgress.every(isProgress) ||
    !isObject(endgameProgress) ||
    !isObject(activityLog) ||
    !Array.isArray(usernames) ||
    !usernames.every((u) => typeof u === 'string')
  ) {
    return { ok: false, error: 'shape' }
  }
  const endgames = cleanRecord(endgameProgress, isEndgameProgress)
  const activity = cleanRecord(activityLog, isFiniteNumber)
  const practice = readPractice(version === 1 ? NO_PRACTICE : data)
  const kidProgress = version >= 3 ? readKids(data.kidProgress) : []
  const kidVisits = version >= 4 ? readVisits(data.kidVisits) : []
  if (!endgames || !activity || !practice || !kidProgress || !kidVisits) {
    return { ok: false, error: 'shape' }
  }
  return {
    ok: true,
    backup: {
      ...(data as unknown as Backup),
      version: BACKUP_VERSION,
      endgameProgress: endgames,
      activityLog: activity,
      ...practice,
      kidProgress,
      kidVisits,
    },
  }
}

/** Incoming records that are new or newer than what is stored (by `stamp`). */
export function newerRecords<T>(
  existing: ReadonlyMap<string, T>,
  incoming: readonly T[],
  key: (record: T) => string,
  stamp: (record: T) => number,
): T[] {
  return incoming.filter((record) => {
    const current = existing.get(key(record))
    return !current || stamp(record) > stamp(current)
  })
}

/** Endgame progress from two devices: more attempts, solved on either, fewest moves. */
export function mergeEndgameProgress(
  a: Record<string, EndgameProgress>,
  b: Record<string, EndgameProgress>,
): Record<string, EndgameProgress> {
  const merged: Record<string, EndgameProgress> = Object.create(null) as Record<
    string,
    EndgameProgress
  >
  for (const [id, p] of safeEntries(a)) merged[id] = p
  for (const [id, p] of safeEntries(b)) {
    const q = merged[id]
    if (!q) {
      merged[id] = p
      continue
    }
    const moves = [p.bestMoves, q.bestMoves].filter((m): m is number => m !== null)
    merged[id] = {
      attempts: Math.max(p.attempts, q.attempts),
      solved: p.solved || q.solved,
      bestMoves: moves.length ? Math.min(...moves) : null,
    }
  }
  return merged
}

/** All safe entries of both records; `combine` decides where both have one. */
function mergeRecords<T>(
  a: Record<string, T>,
  b: Record<string, T>,
  combine: (a: T, b: T) => T,
): Record<string, T> {
  const merged = Object.create(null) as Record<string, T>
  for (const [key, value] of [...safeEntries(a), ...safeEntries(b)]) {
    const current = merged[key]
    merged[key] = current === undefined ? value : combine(current, value)
  }
  return merged
}

/** Activity from two devices: the larger count per day (the same exercise is not counted twice). */
export function mergeActivityLog(a: ActivityLog, b: ActivityLog): ActivityLog {
  return mergeRecords(a, b, Math.max)
}

/** Finished lines from two devices: finished on either one counts. */
export function mergeDone(
  a: Record<string, boolean>,
  b: Record<string, boolean>,
): Record<string, boolean> {
  return mergeRecords(a, b, (x, y) => x || y)
}

/** The better score per mode; anything that is not a mode is left out. */
export function mergeVisionBest(
  a: PracticeProgress['visionBest'],
  b: PracticeProgress['visionBest'],
): PracticeProgress['visionBest'] {
  const merged: PracticeProgress['visionBest'] = {}
  for (const mode of VISION_MODES) {
    const best = Math.max(a[mode] ?? 0, b[mode] ?? 0)
    if (best > 0) merged[mode] = best
  }
  return merged
}

/** The best score and the best streak per user; they may come from different devices. */
export function mergeReflexBest(
  a: Record<string, ReflexBest>,
  b: Record<string, ReflexBest>,
): Record<string, ReflexBest> {
  return mergeRecords(a, b, (x, y) => ({
    bestScore: Math.max(x.bestScore, y.bestScore),
    bestStreak: Math.max(x.bestStreak, y.bestStreak),
  }))
}

/** The larger count per day and category, like `mergeActivityLog`. */
export function mergeDailyBreakdown(
  a: Record<string, Partial<DailyCounts>>,
  b: Record<string, Partial<DailyCounts>>,
): DailyBreakdownLog {
  const merged = Object.create(null) as DailyBreakdownLog
  for (const [day, counts] of [...safeEntries(a), ...safeEntries(b)]) {
    const current = merged[day]
    merged[day] = {
      puzzles: Math.max(current?.puzzles ?? 0, counts.puzzles ?? 0),
      openings: Math.max(current?.openings ?? 0, counts.openings ?? 0),
      sparring: Math.max(current?.sparring ?? 0, counts.sparring ?? 0),
    }
  }
  return merged
}

/**
 * Puzzle stats per user: the device with more attempts wins. Solved puzzles and the best streak keep
 * the higher number, so a level never goes down.
 */
export function mergePackStats(
  a: Record<string, PackStats>,
  b: Record<string, PackStats>,
): Record<string, PackStats> {
  return mergeRecords(a, b, (x, y) => ({
    ...(y.attempts > x.attempts ? y : x),
    solved: Math.max(x.solved, y.solved),
    best: Math.max(x.best, y.best),
  }))
}
