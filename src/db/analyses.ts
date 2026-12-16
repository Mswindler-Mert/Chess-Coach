import type { ClassCounts } from '../core/analysis/types'
import type { Color } from '../core/games/model'
import { forEachChunked, throwIfAborted } from '../core/util/chunked'
import { analysisStore } from './analysisStore'
import { broadcast } from './crossTab'
import { derived } from './derived'
import { db, type AnalysisRecord } from './schema'

export const ANALYSIS_VERSION = 1
export const ENGINE_NAME = 'stockfish-19-lite'

export const DEPTH_OPTIONS = [10, 12, 14, 16] as const
export const DEFAULT_DEPTH = 12

export interface AnalysisSummary {
  counts: Record<Color, ClassCounts>
  accuracy: Record<Color, number | null>
}

export function getAnalysis(gameId: string): Promise<AnalysisRecord | undefined> {
  return db.analyses.get(gameId)
}

export async function saveAnalysis(record: AnalysisRecord): Promise<void> {
  await db.analyses.put(record)
  analysisStore.put(record)
  broadcast({ type: 'analysis-saved', username: record.username, gameId: record.gameId })
}

export async function analyzedGameIds(username: string): Promise<Set<string>> {
  return new Set(await analysisStore.ids(username))
}

/** Per-game error counts for the game list. */
export async function listAnalysisSummaries(
  username: string,
  options?: { signal?: AbortSignal },
): Promise<Map<string, AnalysisSummary>> {
  const signal = options?.signal
  throwIfAborted(signal)
  const records = await analysisStore.all(username)
  const summaries = new Map<string, AnalysisSummary>()
  await forEachChunked(
    records,
    (record) => {
      summaries.set(record.gameId, {
        counts: record.summary,
        accuracy: derived.accuracyOf(record),
      })
    },
    { signal },
  )
  return summaries
}

// --- settings ---

const DEPTH_KEY = 'analysisDepth'

export async function getAnalysisDepth(): Promise<number> {
  const record = await db.settings.get(DEPTH_KEY)
  const value = record?.value
  return typeof value === 'number' && (DEPTH_OPTIONS as readonly number[]).includes(value)
    ? value
    : DEFAULT_DEPTH
}

export async function setAnalysisDepth(depth: number): Promise<void> {
  await db.settings.put({ key: DEPTH_KEY, value: depth })
}

const AUTO_KEY = 'autoAnalyze'

/** Analyse new games without pressing "Start" (default on). */
export async function getAutoAnalyze(): Promise<boolean> {
  const record = await db.settings.get(AUTO_KEY)
  return typeof record?.value === 'boolean' ? record.value : true
}

export async function setAutoAnalyze(on: boolean): Promise<void> {
  await db.settings.put({ key: AUTO_KEY, value: on })
}
