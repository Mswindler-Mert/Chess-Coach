import { describe, expect, it, vi } from 'vitest'
import { fixtureGames, OWNER } from '../../../tests/helpers'
import { gameAccuracy } from '../analysis/accuracy'
import { tagGame } from '../analysis/motifs'
import type { MoveAnalysis } from '../analysis/types'
import { blownEndgames } from '../endgames/fromGames'
import { normalizeGame, type Color, type Game } from '../games/model'
import { buildReplay } from '../games/replay'
import { checkPrinciples } from '../openings/principles'
import { generateHangingDrills } from '../training/hangingDrills'
import { generatePuzzles } from '../training/puzzles'
import { isAbortError } from '../util/chunked'
import {
  createDerivedCache,
  type CachedAnalysis,
  type DerivedCacheDeps,
} from '../util/derivedCache'
import { DIAGNOSIS_VERSION, diagnoseGame } from './diagnosis'
import {
  createDiagnosisResolver,
  isStoredDiagnosisValid,
  toStoredDiagnosis,
  type DiagnosisResolverItem,
  type StoredDiagnosis,
} from './diagnosisPersistence'

function makeMove(
  ply: number,
  color: Color,
  san: string,
  moveClass: MoveAnalysis['moveClass'],
): MoveAnalysis {
  return {
    ply,
    color,
    uci: 'e2e4',
    san,
    winBefore: 55,
    winAfter: moveClass === 'blunder' ? 20 : 40,
    loss: moveClass === 'blunder' ? 35 : 15,
    moveClass,
    phase: ply <= 16 ? 'opening' : 'middlegame',
  }
}

function makeCachedAnalysis(game: Game, overrides?: Partial<CachedAnalysis>): CachedAnalysis {
  const replay = buildReplay(game.pgn)
  const moves: MoveAnalysis[] = replay.moves.map((m, idx) => {
    const color: Color = idx % 2 === 0 ? 'white' : 'black'
    const moveClass: MoveAnalysis['moveClass'] =
      color === game.userColor && idx % 6 === 2
        ? 'blunder'
        : color === game.userColor && idx % 6 === 4
          ? 'mistake'
          : 'good'
    return makeMove(idx + 1, color, m.san, moveClass)
  })
  const counts = (c: Color) => ({
    inaccuracy: moves.filter((m) => m.color === c && m.moveClass === 'inaccuracy').length,
    mistake: moves.filter((m) => m.color === c && m.moveClass === 'mistake').length,
    blunder: moves.filter((m) => m.color === c && m.moveClass === 'blunder').length,
  })
  return {
    gameId: game.id,
    analyzedAt: 1_700_000_000_000,
    version: 1,
    depth: 12,
    positions: [],
    moves,
    summary: { white: counts('white'), black: counts('black') },
    ...overrides,
  }
}

function makeBrokenGame(id: string): { game: Game; analysis: CachedAnalysis } {
  const game: Game = {
    id,
    username: OWNER,
    url: `https://chess.com/game/live/${id}`,
    pgn: 'NOT A VALID PGN !!!',
    timeClass: 'blitz',
    timeControl: '300',
    endTime: 1_700_000_000_000,
    rated: true,
    userColor: 'white',
    white: { username: OWNER, rating: 1200, result: 'win' },
    black: { username: 'opp', rating: 1200, result: 'checkmated' },
    outcome: 'loss',
    resultCode: 'checkmated',
    endReason: 'checkmated',
    opening: null,
    plies: null,
  }
  const analysis: CachedAnalysis = {
    gameId: id,
    analyzedAt: 1_700_000_000_000,
    version: 1,
    depth: 12,
    positions: [],
    moves: [makeMove(3, 'white', 'Bc4', 'blunder'), makeMove(23, 'white', 'Qd4', 'mistake')],
    summary: {
      white: { inaccuracy: 0, mistake: 1, blunder: 1 },
      black: { inaccuracy: 0, mistake: 0, blunder: 0 },
    },
  }
  return { game, analysis }
}

function makeFixtureItems(count = 5): DiagnosisResolverItem[] {
  const games = fixtureGames
    .map((raw) => normalizeGame(raw, OWNER))
    .filter((g): g is Game => g !== null)
  return games.slice(0, count).map((game) => ({ game, analysis: makeCachedAnalysis(game) }))
}

function makeInstrumentedCache(overrides?: Partial<DerivedCacheDeps>) {
  const buildReplaySpy = vi.fn<DerivedCacheDeps['buildReplay']>(buildReplay)
  const diagnoseGameSpy = vi.fn<DerivedCacheDeps['diagnoseGame']>(diagnoseGame)
  const cache = createDerivedCache({
    buildReplay: buildReplaySpy,
    tagGame,
    generatePuzzles,
    generateHangingDrills,
    blownEndgames,
    checkPrinciples,
    gameAccuracy,
    diagnoseGame: diagnoseGameSpy,
    ...overrides,
  })
  return { cache, buildReplaySpy, diagnoseGameSpy }
}

function makeMemoryStore(initial: readonly StoredDiagnosis[] = []) {
  const map = new Map<string, StoredDiagnosis>(initial.map((r) => [r.gameId, r]))
  const batches: StoredDiagnosis[][] = []
  const loadMany = vi.fn<(ids: string[]) => Promise<(unknown | undefined)[]>>(async (ids) =>
    ids.map((id) => map.get(id)),
  )
  const saveMany = vi.fn<(records: StoredDiagnosis[]) => Promise<void>>(async (records) => {
    batches.push(records)
    for (const r of records) map.set(r.gameId, r)
  })
  return { map, batches, loadMany, saveMany }
}

describe('isStoredDiagnosisValid', () => {
  it('accepts valid stored records and rejects version, key, identity, or shape mismatches', () => {
    const [item] = makeFixtureItems(1)
    expect(item).toBeDefined()
    const { game, analysis } = item!
    const diag = diagnoseGame(game, analysis)
    const valid = toStoredDiagnosis(game, analysis, diag)

    expect(isStoredDiagnosisValid(valid, game, analysis)).toBe(true)
    expect(
      isStoredDiagnosisValid({ ...valid, diagnosisVersion: DIAGNOSIS_VERSION + 1 }, game, analysis),
    ).toBe(false)
    expect(isStoredDiagnosisValid({ ...valid, analysisKey: 'wrong:1:12' }, game, analysis)).toBe(
      false,
    )
    expect(isStoredDiagnosisValid({ ...valid, gameKey: 'black:999' }, game, analysis)).toBe(false)
    expect(isStoredDiagnosisValid({ ...valid, gameId: 'other-id' }, game, analysis)).toBe(false)
    expect(isStoredDiagnosisValid({ ...valid, username: 'other-user' }, game, analysis)).toBe(false)

    // Missing/null/invalid shapes
    expect(isStoredDiagnosisValid(null, game, analysis)).toBe(false)
    expect(isStoredDiagnosisValid(undefined, game, analysis)).toBe(false)
    expect(isStoredDiagnosisValid('bad', game, analysis)).toBe(false)
    expect(isStoredDiagnosisValid({ ...valid, diagnosis: null }, game, analysis)).toBe(false)
    expect(
      isStoredDiagnosisValid({ ...valid, diagnosis: { ...diag, hungTotal: -1 } }, game, analysis),
    ).toBe(false)
    expect(
      isStoredDiagnosisValid(
        { ...valid, diagnosis: { ...diag, totalErrors: Number.NaN } },
        game,
        analysis,
      ),
    ).toBe(false)
    expect(
      isStoredDiagnosisValid(
        { ...valid, diagnosis: { ...diag, outcome: 'unknown' } },
        game,
        analysis,
      ),
    ).toBe(false)
    expect(
      isStoredDiagnosisValid(
        { ...valid, diagnosis: { ...diag, replyKey: 'not-a-reply' } },
        game,
        analysis,
      ),
    ).toBe(false)
    expect(
      isStoredDiagnosisValid(
        {
          ...valid,
          diagnosis: { ...diag, hungPieces: { q: 0, r: 0, b: 0 } },
        },
        game,
        analysis,
      ),
    ).toBe(false)
    expect(
      isStoredDiagnosisValid(
        {
          ...valid,
          diagnosis: { ...diag, errors: { '1-5': 'two', '6-10': 0, '11-20': 0, '21+': 0 } },
        },
        game,
        analysis,
      ),
    ).toBe(false)
  })
})

describe('createDiagnosisResolver', () => {
  it('computes cold items, persists in batches <= batchSize, and skips computation after refresh', async () => {
    const items = makeFixtureItems(5)
    expect(items).toHaveLength(5)
    const store = makeMemoryStore()

    // Cold run
    const cold = makeInstrumentedCache()
    const resolver1 = createDiagnosisResolver({
      cache: cold.cache,
      loadMany: store.loadMany,
      saveMany: store.saveMany,
      batchSize: 2,
    })

    const firstResults = await resolver1.resolve(items)
    await resolver1.flush()

    expect(cold.diagnoseGameSpy).toHaveBeenCalledTimes(5)
    expect(store.loadMany).toHaveBeenCalledTimes(1)
    expect(store.saveMany).toHaveBeenCalledTimes(3)
    expect(store.batches.map((b) => b.length)).toEqual([2, 2, 1])
    expect(store.map.size).toBe(5)

    // Simulated page refresh: fresh empty DerivedCache + same backing store
    const warm = makeInstrumentedCache()
    const saveSpy = vi.fn<typeof store.saveMany>(async () => {})
    const resolver2 = createDiagnosisResolver({
      cache: warm.cache,
      loadMany: store.loadMany,
      saveMany: saveSpy,
      batchSize: 2,
    })

    const secondResults = await resolver2.resolve(items)
    await resolver2.flush()

    expect(warm.diagnoseGameSpy).not.toHaveBeenCalled()
    expect(warm.buildReplaySpy).not.toHaveBeenCalled()
    expect(saveSpy).not.toHaveBeenCalled()
    expect(secondResults).toEqual(firstResults)
  })

  it('recomputes only stale or invalid records in a mixed store', async () => {
    const items = makeFixtureItems(4)
    const initialRecords = items.map((item) =>
      toStoredDiagnosis(item.game, item.analysis, diagnoseGame(item.game, item.analysis)),
    )
    // Corrupt/stale two records: index 1 old version, index 2 different analysisKey
    initialRecords[1] = { ...initialRecords[1]!, diagnosisVersion: DIAGNOSIS_VERSION - 1 }
    initialRecords[2] = { ...initialRecords[2]!, analysisKey: '999:1:10' }

    const store = makeMemoryStore(initialRecords)
    const { cache, diagnoseGameSpy } = makeInstrumentedCache()
    const resolver = createDiagnosisResolver({
      cache,
      loadMany: store.loadMany,
      saveMany: store.saveMany,
    })

    const results = await resolver.resolve(items)
    await resolver.flush()

    expect(diagnoseGameSpy).toHaveBeenCalledTimes(2)
    expect(store.saveMany).toHaveBeenCalledTimes(1)
    expect(store.batches[0]!.map((r) => r.gameId)).toEqual([items[1]!.game.id, items[2]!.game.id])
    expect(results).toHaveLength(4)
  })

  it('does not call loadMany when all items hit memory cache', async () => {
    const items = makeFixtureItems(3)
    const store = makeMemoryStore()
    const { cache } = makeInstrumentedCache()
    const resolver = createDiagnosisResolver({
      cache,
      loadMany: store.loadMany,
      saveMany: store.saveMany,
    })

    const first = await resolver.resolve(items)
    await resolver.flush()
    expect(store.loadMany).toHaveBeenCalledTimes(1)

    const second = await resolver.resolve(items)
    expect(store.loadMany).toHaveBeenCalledTimes(1)
    expect(second).toEqual(first)
  })

  it('persists broken-PGN diagnoses and does not recompute them on next cold load', async () => {
    const broken = makeBrokenGame('broken-pgn-1')
    const store = makeMemoryStore()

    const first = makeInstrumentedCache()
    const resolver1 = createDiagnosisResolver({
      cache: first.cache,
      loadMany: store.loadMany,
      saveMany: store.saveMany,
    })
    const [res1] = await resolver1.resolve([broken])
    await resolver1.flush()

    expect(res1).toMatchObject({ hungTotal: 0, totalErrors: 2, gameBlunders: 1, replyKey: null })
    expect(first.diagnoseGameSpy).toHaveBeenCalledTimes(1)
    expect(store.map.size).toBe(1)

    const second = makeInstrumentedCache()
    const resolver2 = createDiagnosisResolver({
      cache: second.cache,
      loadMany: store.loadMany,
      saveMany: store.saveMany,
    })
    const [res2] = await resolver2.resolve([broken])
    expect(second.diagnoseGameSpy).not.toHaveBeenCalled()
    expect(res2).toEqual(res1)
  })

  it('persists emptyGameDiagnosis when diagnoseGame throws and does not retry on next load', async () => {
    const [item] = makeFixtureItems(1)
    expect(item).toBeDefined()
    const store = makeMemoryStore()

    const first = makeInstrumentedCache({
      diagnoseGame: vi.fn<DerivedCacheDeps['diagnoseGame']>(() => {
        throw new Error('unexpected crash')
      }),
    })
    const resolver1 = createDiagnosisResolver({
      cache: first.cache,
      loadMany: store.loadMany,
      saveMany: store.saveMany,
    })
    const [res1] = await resolver1.resolve([item!])
    await resolver1.flush()

    expect(res1).toMatchObject({
      hungTotal: 0,
      totalErrors: 0,
      gameBlunders: 0,
      replyKey: null,
      outcome: item!.game.outcome,
    })
    expect(store.map.size).toBe(1)

    const second = makeInstrumentedCache()
    const resolver2 = createDiagnosisResolver({
      cache: second.cache,
      loadMany: store.loadMany,
      saveMany: store.saveMany,
    })
    const [res2] = await resolver2.resolve([item!])
    expect(second.diagnoseGameSpy).not.toHaveBeenCalled()
    expect(res2).toEqual(res1)
  })

  it('falls back to computing all items when loadMany rejects', async () => {
    const items = makeFixtureItems(2)
    const saveMany = vi.fn<(records: StoredDiagnosis[]) => Promise<void>>(async () => {})
    const { cache, diagnoseGameSpy } = makeInstrumentedCache()
    const resolver = createDiagnosisResolver({
      cache,
      loadMany: vi.fn<(ids: string[]) => Promise<(unknown | undefined)[]>>(async () => {
        throw new Error('IndexedDB read error')
      }),
      saveMany,
    })

    const results = await resolver.resolve(items)
    await resolver.flush()

    expect(diagnoseGameSpy).toHaveBeenCalledTimes(2)
    expect(saveMany).toHaveBeenCalledTimes(1)
    expect(results).toHaveLength(2)
  })

  it('resolves both resolve() and flush() even if saveMany rejects', async () => {
    const items = makeFixtureItems(2)
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const { cache } = makeInstrumentedCache()
      const resolver = createDiagnosisResolver({
        cache,
        loadMany: async () => [],
        saveMany: async () => {
          throw new Error('QuotaExceededError')
        },
      })

      const results = await resolver.resolve(items)
      await expect(resolver.flush()).resolves.toBeUndefined()
      expect(results).toHaveLength(2)
      expect(warnSpy).toHaveBeenCalledTimes(1)
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('persists items computed before AbortSignal triggers and rejects with AbortError', async () => {
    const items = makeFixtureItems(5)
    const store = makeMemoryStore()
    const controller = new AbortController()
    let calls = 0

    const { cache } = makeInstrumentedCache({
      diagnoseGame: vi.fn<DerivedCacheDeps['diagnoseGame']>((game, analysis, replay) => {
        calls++
        const result = diagnoseGame(game, analysis, replay)
        if (calls === 2) {
          controller.abort()
        }
        return result
      }),
    })

    const resolver = createDiagnosisResolver({
      cache,
      loadMany: store.loadMany,
      saveMany: store.saveMany,
      batchSize: 10,
    })

    let caught: unknown
    try {
      await resolver.resolve(items, { signal: controller.signal })
    } catch (err) {
      caught = err
    }

    expect(isAbortError(caught)).toBe(true)
    await resolver.flush()
    expect(store.map.size).toBe(2)
    expect(store.saveMany).toHaveBeenCalledTimes(1)
  })

  it('preserves input order across memory hits, disk hits, and freshly computed items', async () => {
    const items = makeFixtureItems(3)
    const expected = items.map((i) => diagnoseGame(i.game, i.analysis))

    // Item 1 on disk, item 0 in memory, item 2 cold
    const diskRecord = toStoredDiagnosis(items[1]!.game, items[1]!.analysis, expected[1]!)
    const store = makeMemoryStore([diskRecord])
    const { cache } = makeInstrumentedCache()
    cache.primeDiagnosis(items[0]!.game, items[0]!.analysis, expected[0]!)

    const resolver = createDiagnosisResolver({
      cache,
      loadMany: store.loadMany,
      saveMany: store.saveMany,
    })

    const results = await resolver.resolve(items)
    await resolver.flush()

    expect(store.loadMany).toHaveBeenCalledWith([items[1]!.game.id, items[2]!.game.id])
    expect(results).toEqual(expected)
  })
})
