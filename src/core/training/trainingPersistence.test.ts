import { Chess } from 'chess.js'
import { describe, expect, it, vi } from 'vitest'
import { fixtureGames, OWNER } from '../../../tests/helpers'
import { gameAccuracy } from '../analysis/accuracy'
import { analyzeGame, type Evaluator } from '../analysis/analyzeGame'
import { tagGame } from '../analysis/motifs'
import { blownEndgames } from '../endgames/fromGames'
import { normalizeGame, type Game } from '../games/model'
import { buildReplay } from '../games/replay'
import { checkPrinciples } from '../openings/principles'
import { diagnoseGame } from '../stats/diagnosis'
import { isAbortError } from '../util/chunked'
import {
  createDerivedCache,
  type CachedAnalysis,
  type DerivedCacheDeps,
} from '../util/derivedCache'
import { generateHangingDrills } from './hangingDrills'
import { generatePuzzles } from './puzzles'
import {
  createTrainingResolver,
  isStoredTrainingValid,
  toStoredTraining,
  TRAINING_VERSION,
  type StoredTrainingData,
  type TrainingResolverItem,
} from './trainingPersistence'

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

/**
 * A deterministic fake engine: scores swing from ply to ply (so there are mistakes and blunders)
 * and the "best" move is the most valuable capture (so there are hanging pieces, missed free
 * pieces and puzzles whose solution differs from the game move).
 */
async function fakeAnalysis(game: Game): Promise<CachedAnalysis> {
  const replay = buildReplay(game.pgn)
  const evaluate: Evaluator = async ({ fen, moves }) => {
    const legal = new Chess(fen).moves({ verbose: true })
    const captures = legal
      .filter((m) => m.captured)
      .sort((a, b) => VALUE[b.captured!]! - VALUE[a.captured!]!)
    const best = captures[0] ?? legal.find((m) => m.lan !== replay.moves[moves.length]?.uci)
    return {
      score: { type: 'cp', value: ((moves.length * 137) % 900) - 450 },
      bestMove: best?.lan ?? null,
      pv: best ? [best.lan] : [],
      depth: 12,
    }
  }
  const analysis = await analyzeGame(replay, evaluate)
  return { ...analysis, gameId: game.id, analyzedAt: 1_700_000_000_000, version: 1, depth: 12 }
}

const games = fixtureGames
  .map((raw) => normalizeGame(raw, OWNER))
  .filter((g): g is Game => g !== null)
  .slice(0, 6)
const items: TrainingResolverItem[] = await Promise.all(
  games.map(async (game) => ({ game, analysis: await fakeAnalysis(game) })),
)

function brokenItem(): TrainingResolverItem {
  const { game, analysis } = items[0]!
  return {
    game: { ...game, id: 'broken', pgn: 'NOT A VALID PGN !!!' },
    analysis: { ...analysis, gameId: 'broken' },
  }
}

function makeCache(overrides?: Partial<DerivedCacheDeps>) {
  const spies = {
    buildReplay: vi.fn<DerivedCacheDeps['buildReplay']>(buildReplay),
    tagGame: vi.fn<DerivedCacheDeps['tagGame']>(tagGame),
    generatePuzzles: vi.fn<DerivedCacheDeps['generatePuzzles']>(generatePuzzles),
    generateHangingDrills: vi.fn<DerivedCacheDeps['generateHangingDrills']>(generateHangingDrills),
  }
  const cache = createDerivedCache({
    ...spies,
    blownEndgames,
    checkPrinciples,
    gameAccuracy,
    diagnoseGame,
    ...overrides,
  })
  return { cache, spies }
}

function makeStore(initial: readonly StoredTrainingData[] = []) {
  const map = new Map<string, StoredTrainingData>(initial.map((r) => [r.gameId, r]))
  const batches: StoredTrainingData[][] = []
  const loadMany = vi.fn<(ids: string[]) => Promise<(unknown | undefined)[]>>(async (ids) =>
    // Like IndexedDB: a structured clone, never the stored object itself.
    ids.map((id) => structuredClone(map.get(id))),
  )
  const saveMany = vi.fn<(records: StoredTrainingData[]) => Promise<void>>(async (records) => {
    batches.push(records)
    for (const r of records) map.set(r.gameId, structuredClone(r))
  })
  return { map, batches, loadMany, saveMany }
}

/** Fills a store the way a first open does: compute everything, then write. */
async function filledStore(list: readonly TrainingResolverItem[] = items) {
  const store = makeStore()
  const { cache } = makeCache()
  const resolver = createTrainingResolver({ cache, ...store })
  await resolver.resolve(list)
  await resolver.flush()
  return store
}

describe('toStoredTraining / isStoredTrainingValid', () => {
  it('accepts its own record and rejects any key, version or shape mismatch', () => {
    const { game, analysis } = items[0]!
    const { cache } = makeCache()
    const record = toStoredTraining(game, analysis, cache.trainingOf(game, analysis))
    expect(record.trainingVersion).toBe(TRAINING_VERSION)
    expect(record.motifs).toHaveLength(analysis.moves.length)
    expect(isStoredTrainingValid(record, game, analysis)).toBe(true)

    expect(isStoredTrainingValid({ ...record, trainingVersion: 0 }, game, analysis)).toBe(false)
    expect(isStoredTrainingValid(record, game, { ...analysis, analyzedAt: 1 })).toBe(false)
    expect(isStoredTrainingValid(record, { ...game, pgn: `${game.pgn} ` }, analysis)).toBe(false)
    expect(isStoredTrainingValid(record, { ...game, userColor: 'black' }, analysis)).toBe(false)
    expect(isStoredTrainingValid({ ...record, motifs: [] }, game, analysis)).toBe(false)
    const badMotif = record.motifs.map((row, i) => (i === 0 ? ['not-a-motif'] : row))
    expect(isStoredTrainingValid({ ...record, motifs: badMotif }, game, analysis)).toBe(false)
    expect(isStoredTrainingValid({ ...record, puzzles: [{}] }, game, analysis)).toBe(false)
    expect(isStoredTrainingValid({ ...record, drills: null }, game, analysis)).toBe(false)
    expect(isStoredTrainingValid(null, game, analysis)).toBe(false)
  })

  it('stores one motif row per move for an unreadable PGN, so it stays valid', () => {
    const { game, analysis } = brokenItem()
    const { cache } = makeCache()
    const record = toStoredTraining(game, analysis, cache.trainingOf(game, analysis))
    expect(record.motifs).toHaveLength(analysis.moves.length)
    expect(record.motifs.every((row) => row.length === 0)).toBe(true)
    expect(record.puzzles).toEqual([])
    expect(record.drills).toEqual([])
    expect(isStoredTrainingValid(record, game, analysis)).toBe(true)
  })
})

describe('createTrainingResolver', () => {
  it('round-trips: stored data equals a fresh computation', async () => {
    const store = await filledStore()
    expect(store.map.size).toBe(items.length)

    const { cache, spies } = makeCache()
    const resolver = createTrainingResolver({ cache, ...store })
    await resolver.resolve(items)
    const { cache: fresh } = makeCache()
    let puzzles = 0
    let drills = 0
    for (const { game, analysis } of items) {
      const data = cache.trainingOf(game, analysis)
      expect(data).toEqual(fresh.trainingOf(game, analysis))
      puzzles += data.puzzles.length
      drills += data.drills.length
    }
    // The fake engine must produce real content, or this test would prove little.
    expect(puzzles).toBeGreaterThan(0)
    expect(drills).toBeGreaterThan(0)
    expect(spies.buildReplay).not.toHaveBeenCalled()
    expect(spies.tagGame).not.toHaveBeenCalled()
    expect(spies.generateHangingDrills).not.toHaveBeenCalled()
  })

  it('computes and writes missing records in batches', async () => {
    const store = makeStore()
    const { cache } = makeCache()
    const resolver = createTrainingResolver({ cache, ...store, batchSize: 4 })
    await resolver.resolve(items)
    await resolver.flush()
    expect(store.batches.map((b) => b.length)).toEqual([4, 2])
    expect(store.loadMany).toHaveBeenCalledTimes(1)
  })

  it('skips the store entirely when everything is in memory', async () => {
    const store = makeStore()
    const { cache } = makeCache()
    const resolver = createTrainingResolver({ cache, ...store })
    await resolver.resolve(items)
    await resolver.resolve(items)
    expect(store.loadMany).toHaveBeenCalledTimes(1)
  })

  it('does not recompute a broken game on the next open', async () => {
    const broken = brokenItem()
    const store = await filledStore([broken])
    expect(store.map.get('broken')?.motifs).toHaveLength(broken.analysis.moves.length)

    const { cache, spies } = makeCache()
    const resolver = createTrainingResolver({ cache, ...store })
    await resolver.resolve([broken])
    await resolver.flush()
    expect(spies.buildReplay).not.toHaveBeenCalled()
    expect(store.saveMany).toHaveBeenCalledTimes(1) // only the first fill
  })

  it('recomputes and overwrites in place when the version or analysis changed', async () => {
    const store = await filledStore()
    const first = items[0]!
    store.map.set(first.game.id, { ...store.map.get(first.game.id)!, trainingVersion: -1 })
    const reanalysed = { ...items[1]!, analysis: { ...items[1]!.analysis, analyzedAt: 42 } }

    const { cache, spies } = makeCache()
    const resolver = createTrainingResolver({ cache, ...store })
    await resolver.resolve([first, reanalysed, ...items.slice(2)])
    await resolver.flush()
    expect(spies.buildReplay).toHaveBeenCalledTimes(2)
    expect(store.map.size).toBe(items.length)
    expect(store.map.get(first.game.id)?.trainingVersion).toBe(TRAINING_VERSION)
    expect(store.map.get(reanalysed.game.id)?.analysisKey).toBe('42:1:12')
  })

  it('read-only mode loads stored motifs but never computes or writes', async () => {
    const store = await filledStore(items.slice(0, 3))
    store.saveMany.mockClear()
    const { cache, spies } = makeCache()
    const resolver = createTrainingResolver({ cache, ...store })
    await resolver.resolve(items, { mode: 'read-only' })
    await resolver.flush()

    expect(spies.buildReplay).not.toHaveBeenCalled()
    expect(store.saveMany).not.toHaveBeenCalled()
    for (const { game, analysis } of items.slice(0, 3)) {
      expect(cache.hasTraining(game, analysis)).toBe(true)
    }
    for (const { game, analysis } of items.slice(3)) {
      expect(cache.hasMotifs(game, analysis)).toBe(false)
    }
    // What the dashboard then does for the missing games: motifs only, no drill search.
    for (const { game, analysis } of items) cache.motifsOf(game, analysis)
    expect(spies.generateHangingDrills).not.toHaveBeenCalled()
    expect(spies.generatePuzzles).not.toHaveBeenCalled()
  })

  it('treats a failed read as a miss and a failed write as a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { cache } = makeCache()
    const resolver = createTrainingResolver({
      cache,
      loadMany: () => Promise.reject(new Error('read failed')),
      saveMany: () => Promise.reject(new Error('write failed')),
    })
    await resolver.resolve(items.slice(0, 2))
    await resolver.flush()
    const { game, analysis } = items[0]!
    expect(cache.hasTraining(game, analysis)).toBe(true)
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('stops with an AbortError when the signal is aborted', async () => {
    const store = makeStore()
    const { cache } = makeCache()
    const resolver = createTrainingResolver({ cache, ...store })
    const controller = new AbortController()
    controller.abort()
    const error = await resolver.resolve(items, { signal: controller.signal }).catch((e) => e)
    expect(isAbortError(error)).toBe(true)
    expect(store.loadMany).not.toHaveBeenCalled()
  })

  it('notifies subscribers only after a full resolve that computed something', async () => {
    const store = makeStore()
    const { cache } = makeCache()
    const resolver = createTrainingResolver({ cache, ...store })
    const listener = vi.fn<() => void>()
    const unsubscribe = resolver.subscribe(listener)
    await resolver.resolve(items.slice(0, 2), { mode: 'read-only' })
    expect(listener).not.toHaveBeenCalled()
    await resolver.resolve(items.slice(0, 2))
    expect(listener).toHaveBeenCalledTimes(1)
    await resolver.resolve(items.slice(0, 2)) // all in memory: nothing computed
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    await resolver.resolve(items.slice(2, 3))
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('store() writes the record of a freshly analysed game', async () => {
    const store = makeStore()
    const { cache } = makeCache()
    const resolver = createTrainingResolver({ cache, ...store })
    const { game, analysis } = items[0]!
    resolver.store(game, analysis)
    await resolver.flush()
    expect(isStoredTrainingValid(store.map.get(game.id), game, analysis)).toBe(true)
  })
})
