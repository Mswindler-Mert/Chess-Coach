import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  mergeActivityLog,
  mergeDailyBreakdown,
  mergeDone,
  mergeEndgameProgress,
  mergePackStats,
  mergeReflexBest,
  mergeVisionBest,
  newerRecords,
  type Backup,
  type PracticeProgress,
} from '../core/backup/backup'
import { mergeKidProgress } from '../core/kids/progress'
import { mergeVisits } from '../core/kids/visits'
import { VISION_MODES } from '../core/training/vision'
import { analysisStore } from './analysisStore'
import { broadcast } from './crossTab'
import { BREAKDOWN_KEY, getActivityLog, getDailyBreakdown } from './daily'
import { derived } from './derived'
import { getEndgameProgress } from './endgames'
import { invalidateGames } from './games'
import { getAllReflexBests, reflexKey } from './hanging'
import { LESSON_PROGRESS_KEY } from './lessons'
import {
  getGuideProgress,
  OPENING_KNOWN_KEY,
  OPENING_PROGRESS_KEY,
  TACTIC_PROGRESS_KEY,
} from './openings'
import { ENDGAME_STATS_KEY, getAllPackStats, PACK_STATS_KEY } from './pack'
import { db, type SettingRecord } from './schema'
import { getAllVisionBests, visionBestKey } from './vision'

async function readPractice(): Promise<PracticeProgress> {
  const [
    openingProgress,
    tacticProgress,
    lessonProgress,
    visionBest,
    reflexBest,
    dailyBreakdown,
    packStats,
    endgameStats,
    openingKnown,
  ] = await Promise.all([
    getGuideProgress(OPENING_PROGRESS_KEY),
    getGuideProgress(TACTIC_PROGRESS_KEY),
    getGuideProgress(LESSON_PROGRESS_KEY),
    getAllVisionBests(),
    getAllReflexBests(),
    getDailyBreakdown(),
    getAllPackStats(),
    getAllPackStats('endgame'),
    getGuideProgress(OPENING_KNOWN_KEY),
  ])
  return {
    openingProgress,
    tacticProgress,
    lessonProgress,
    visionBest,
    reflexBest,
    dailyBreakdown,
    packStats,
    endgameStats,
    openingKnown,
  }
}

/** The settings rows that hold this device's practice progress combined with the file's. */
function mergedPractice(here: PracticeProgress, file: PracticeProgress): SettingRecord[] {
  const vision = mergeVisionBest(here.visionBest, file.visionBest)
  const reflex = mergeReflexBest(here.reflexBest, file.reflexBest)
  return [
    {
      key: OPENING_PROGRESS_KEY,
      value: mergeDone(here.openingProgress, file.openingProgress),
    },
    { key: TACTIC_PROGRESS_KEY, value: mergeDone(here.tacticProgress, file.tacticProgress) },
    { key: LESSON_PROGRESS_KEY, value: mergeDone(here.lessonProgress, file.lessonProgress) },
    { key: BREAKDOWN_KEY, value: mergeDailyBreakdown(here.dailyBreakdown, file.dailyBreakdown) },
    { key: PACK_STATS_KEY, value: mergePackStats(here.packStats, file.packStats) },
    { key: ENDGAME_STATS_KEY, value: mergePackStats(here.endgameStats, file.endgameStats) },
    { key: OPENING_KNOWN_KEY, value: mergeDone(here.openingKnown, file.openingKnown) },
    ...VISION_MODES.filter((mode) => vision[mode]).map((mode) => ({
      key: visionBestKey(mode),
      value: vision[mode],
    })),
    ...Object.entries(reflex).map(([username, value]) => ({ key: reflexKey(username), value })),
  ]
}

/** Everything worth carrying to another device, as one object. */
export async function exportBackup(now: number): Promise<Backup> {
  const [analyses, puzzleProgress, endgameProgress, activityLog, practice, kids, kidVisits] =
    await Promise.all([
      db.analyses.toArray(),
      db.puzzleProgress.toArray(),
      getEndgameProgress(),
      getActivityLog(),
      readPractice(),
      db.kidProgress.toArray(),
      db.kidVisits.toArray(),
    ])
  const usernames = [...new Set(analyses.map((a) => a.username))].sort()
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now,
    usernames,
    analyses,
    puzzleProgress,
    endgameProgress,
    activityLog,
    ...practice,
    // An unfinished visit only means something on this device.
    kidProgress: kids.map((record) => ({ ...record, save: null })),
    kidVisits,
  }
}

export interface ImportResult {
  analyses: number
  puzzleProgress: number
  usernames: string[]
}

/**
 * Merges a checked backup into this device: newer analyses and puzzle progress replace older ones,
 * all other progress is combined, keeping the better value. Nothing on this device is deleted.
 */
export async function importBackup(backup: Backup): Promise<ImportResult> {
  const result = await db.transaction(
    'rw',
    [db.analyses, db.puzzleProgress, db.settings, db.kidProgress, db.kidVisits],
    async () => {
      const storedAnalyses = await db.analyses.bulkGet(backup.analyses.map((a) => a.gameId))
      const analysisMap = new Map(
        storedAnalyses.filter((a) => a !== undefined).map((a) => [a.gameId, a]),
      )
      const analyses = newerRecords(
        analysisMap,
        backup.analyses,
        (a) => a.gameId,
        (a) => a.analyzedAt,
      )
      await db.analyses.bulkPut(analyses)

      const storedProgress = await db.puzzleProgress.bulkGet(
        backup.puzzleProgress.map((p) => p.puzzleId),
      )
      const progressMap = new Map(
        storedProgress.filter((p) => p !== undefined).map((p) => [p.puzzleId, p]),
      )
      const progress = newerRecords(
        progressMap,
        backup.puzzleProgress,
        (p) => p.puzzleId,
        (p) => p.lastAttemptAt,
      )
      await db.puzzleProgress.bulkPut(progress)

      const storedKids = await db.kidProgress.bulkGet(backup.kidProgress.map((k) => k.stopId))
      await db.kidProgress.bulkPut(
        backup.kidProgress.map((record, i) => {
          const here = storedKids[i]
          return here ? mergeKidProgress(here, record) : record
        }),
      )

      const visits = mergeVisits(await db.kidVisits.toArray(), backup.kidVisits)
      await db.kidVisits.clear()
      await db.kidVisits.bulkPut(visits)

      const [endgames, log, practice] = await Promise.all([
        getEndgameProgress(),
        getActivityLog(),
        readPractice(),
      ])
      await db.settings.bulkPut([
        { key: 'endgameProgress', value: mergeEndgameProgress(endgames, backup.endgameProgress) },
        { key: 'activityLog', value: mergeActivityLog(log, backup.activityLog) },
        ...mergedPractice(practice, backup),
      ])
      return {
        analyses: analyses.length,
        puzzleProgress: progress.length,
        usernames: backup.usernames,
      }
    },
  )
  derived.clear()
  invalidateGames()
  analysisStore.invalidate()
  broadcast({ type: 'all-changed' })
  return result
}
