import type { Motif } from '../core/analysis/motifs'
import type { ReflexBest } from '../core/backup/backup'
import { applyGameFilter } from '../core/games/filter'
import type { Game } from '../core/games/model'
import type { Replay } from '../core/games/replay'
import { generateBlunderChecks, type BlunderCheckDrill } from '../core/training/blunderCheck'
import { generateReflexQuestions, type ReflexQuestion } from '../core/training/blunderHunter'
import type { HangingDrill } from '../core/training/hangingDrills'
import { forEachChunked, throwIfAborted } from '../core/util/chunked'
import { analysisStore } from './analysisStore'
import { broadcast } from './crossTab'
import { derived } from './derived'
import { getGameFilter, listGames } from './games'
import { db, type AnalysisRecord } from './schema'
import { analysedItems, resolveTraining } from './training'

interface AnalysedGameBundle {
  game: Game
  replay: Replay
  analysis: Readonly<AnalysisRecord>
  motifs: Motif[][]
}

async function loadAnalysedBundles(
  username: string,
  now: number,
  options?: { signal?: AbortSignal },
): Promise<AnalysedGameBundle[]> {
  const signal = options?.signal
  throwIfAborted(signal)
  const [all, filter] = await Promise.all([listGames(username), getGameFilter()])
  throwIfAborted(signal)
  const games = applyGameFilter(all, filter, now)
  const analyses = await analysisStore.getMany(
    username,
    games.map((g) => g.id),
  )
  const bundles: AnalysedGameBundle[] = []
  await forEachChunked(
    games,
    (game, i) => {
      const analysis = analyses[i]
      if (!analysis) return
      const replay = derived.replayOf(game)
      if (!replay) return
      bundles.push({ game, replay, analysis, motifs: derived.motifsOf(game, analysis) })
    },
    { signal },
  )
  return bundles
}

/** Hanging-piece drills from the analysed games in the shared filter (tempos + date range). */
export async function loadHangingDrills(
  username: string,
  now: number,
  options?: { signal?: AbortSignal },
): Promise<HangingDrill[]> {
  const signal = options?.signal
  throwIfAborted(signal)
  const [all, filter] = await Promise.all([listGames(username), getGameFilter()])
  throwIfAborted(signal)
  const games = applyGameFilter(all, filter, now)
  const analyses = await analysisStore.getMany(
    username,
    games.map((g) => g.id),
  )
  await resolveTraining(analysedItems(games, analyses), { signal })
  const drills: HangingDrill[] = []
  await forEachChunked(
    games,
    (game, i) => {
      const analysis = analyses[i]
      if (!analysis) return
      drills.push(...derived.drillsOf(game, analysis))
    },
    { signal },
  )
  return drills
}

/** 2-choice reflex questions ("Boşa Koyma Avcısı") from the user's analysed mistakes & blunders. */
export async function loadReflexQuestions(
  username: string,
  now: number,
  options?: { signal?: AbortSignal },
): Promise<ReflexQuestion[]> {
  const bundles = await loadAnalysedBundles(username, now, options)
  const questions: ReflexQuestion[] = []
  await forEachChunked(
    bundles,
    (b) => {
      questions.push(...generateReflexQuestions(b.game, b.replay, b.analysis, b.motifs))
    },
    { signal: options?.signal },
  )
  return questions
}

/** Two-step "check before you move" drills from mistakes where the opponent created a threat. */
export async function loadBlunderChecks(
  username: string,
  now: number,
  options?: { signal?: AbortSignal },
): Promise<BlunderCheckDrill[]> {
  const bundles = await loadAnalysedBundles(username, now, options)
  const drills: BlunderCheckDrill[] = []
  await forEachChunked(
    bundles,
    (b) => {
      drills.push(...generateBlunderChecks(b.game, b.replay, b.analysis, b.motifs))
    },
    { signal: options?.signal },
  )
  return drills
}

const REFLEX_PREFIX = 'reflexBest:'

export function reflexKey(username: string): string {
  return `${REFLEX_PREFIX}${username}`
}

function readReflexBest(value: unknown): ReflexBest {
  const val = (typeof value === 'object' && value !== null ? value : {}) as Partial<ReflexBest>
  return {
    bestScore: typeof val.bestScore === 'number' && val.bestScore > 0 ? val.bestScore : 0,
    bestStreak: typeof val.bestStreak === 'number' && val.bestStreak > 0 ? val.bestStreak : 0,
  }
}

export async function getReflexBest(username: string): Promise<ReflexBest> {
  return readReflexBest((await db.settings.get(reflexKey(username)))?.value)
}

/** The records of every user on this device, by username. */
export async function getAllReflexBests(): Promise<Record<string, ReflexBest>> {
  const rows = await db.settings.where('key').startsWith(REFLEX_PREFIX).toArray()
  return Object.fromEntries(
    rows.map((row) => [row.key.slice(REFLEX_PREFIX.length), readReflexBest(row.value)]),
  )
}

export async function saveReflexBest(username: string, best: ReflexBest): Promise<void> {
  await db.settings.put({ key: reflexKey(username), value: best })
  broadcast({ type: 'progress-changed', username })
}
