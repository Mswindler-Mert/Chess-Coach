import { describe, expect, it, vi } from 'vitest'
import { fixtureGames, OWNER } from '../../../tests/helpers'
import type { Motif } from '../analysis/motifs'
import type { OwnEndgame } from '../endgames/fromGames'
import { normalizeGame, type Game } from '../games/model'
import { buildReplay, type Replay } from '../games/replay'
import { checkPrinciples, type PrincipleWarning } from '../openings/principles'
import type { GameDiagnosis } from '../stats/diagnosis'
import type { HangingDrill } from '../training/hangingDrills'
import type { Puzzle } from '../training/puzzles'
import { createDerivedCache, type CachedAnalysis, type DerivedCacheDeps } from './derivedCache'

function makeGame(id: string, pgn = `pgn-${id}`): Game {
  return {
    id,
    username: 'alice',
    source: 'chesscom',
    url: `https://chess.com/game/live/${id}`,
    pgn,
    timeClass: 'blitz',
    timeControl: '300',
    endTime: 1_700_000_000_000,
    rated: true,
    userColor: 'white',
    white: { username: 'alice', rating: 1200, result: 'win' },
    black: { username: 'bob', rating: 1200, result: 'resigned' },
    outcome: 'win',
    resultCode: 'win',
    endReason: 'resigned',
    opening: null,
    plies: 2,
  }
}

function makeAnalysis(gameId: string, overrides?: Partial<CachedAnalysis>): CachedAnalysis {
  return {
    gameId,
    analyzedAt: 1000,
    version: 1,
    depth: 12,
    positions: [],
    moves: [],
    summary: {
      white: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
      black: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
    },
    ...overrides,
  }
}

function makeMockDeps() {
  const deps: DerivedCacheDeps = {
    buildReplay: vi.fn<DerivedCacheDeps['buildReplay']>((pgn: string): Replay => {
      if (pgn === 'BAD') throw new Error('Invalid PGN')
      return { startFen: `fen:${pgn}`, moves: [] }
    }),
    tagGame: vi.fn<DerivedCacheDeps['tagGame']>((): Motif[][] => [['hanging-piece']]),
    generatePuzzles: vi.fn<DerivedCacheDeps['generatePuzzles']>(
      (game): Puzzle[] =>
        [
          {
            id: `${game.id}:1`,
            gameId: game.id,
            ply: 1,
            fen: '',
            startFen: '',
            moves: [],
            color: 'white',
            phase: 'opening',
            moveClass: 'blunder',
            motifs: ['hanging-piece'],
            played: { uci: 'a2a3', san: 'a3' },
            solution: { uci: 'e2e4', san: 'e4' },
            bestScore: { type: 'cp', value: 20 },
            solutionPvUci: ['e2e4'],
            refutation: [],
            refutationUci: [],
            winBefore: 50,
            winAfter: 20,
            endTime: game.endTime,
          },
        ] as Puzzle[],
    ),
    generateHangingDrills: vi.fn<DerivedCacheDeps['generateHangingDrills']>(
      (game): HangingDrill[] =>
        [
          {
            id: `hang:own:${game.id}:1`,
            kind: 'own',
            gameId: game.id,
            ply: 1,
            fen: '',
            fenBefore: '',
            color: 'white',
            answer: ['e4'],
            playedSan: 'e4',
            playedUci: 'e2e4',
            bestSan: null,
            bestUci: null,
            endTime: game.endTime,
          },
        ] as HangingDrill[],
    ),
    blownEndgames: vi.fn<DerivedCacheDeps['blownEndgames']>(
      (game): OwnEndgame[] =>
        [
          {
            id: `${game.id}:40`,
            fen: '',
            color: 'white',
            goal: 'win',
            moveLimit: 40,
            gameId: game.id,
            ply: 40,
            playedSan: 'Kf2',
            winBefore: 90,
            endTime: game.endTime,
          },
        ] as OwnEndgame[],
    ),
    checkPrinciples: vi.fn<DerivedCacheDeps['checkPrinciples']>((): PrincipleWarning[] => [
      { principle: 'early-queen', ply: 5, count: 1 },
    ]),
    gameAccuracy: vi.fn<DerivedCacheDeps['gameAccuracy']>(() => ({ white: 82.5, black: 74.0 })),
    diagnoseGame: vi.fn<DerivedCacheDeps['diagnoseGame']>(
      (game, _analysis, replay): GameDiagnosis => ({
        hungPieces: { q: 0, r: 0, b: 0, n: replay ? 1 : 0 },
        hungTotal: replay ? 1 : 0,
        errors: { '1-5': 1, '6-10': 0, '11-20': 0, '21+': 0 },
        blunders: { '1-5': 1, '6-10': 0, '11-20': 0, '21+': 0 },
        totalErrors: 1,
        gameBlunders: 1,
        replyKey: replay ? 'e4-e5' : null,
        outcome: game.outcome,
      }),
    ),
  }
  return deps
}

describe('createDerivedCache', () => {
  it('caches every derivation for the same game and analysis', () => {
    const deps = makeMockDeps()
    const cache = createDerivedCache(deps)
    const game = makeGame('g1')
    const analysis = makeAnalysis('g1')

    expect(cache.replayOf(game)).toEqual({ startFen: 'fen:pgn-g1', moves: [] })
    expect(cache.replayOf(game)).toEqual({ startFen: 'fen:pgn-g1', moves: [] })
    expect(deps.buildReplay).toHaveBeenCalledTimes(1)

    expect(cache.motifsOf(game, analysis)).toEqual([['hanging-piece']])
    expect(cache.motifsOf(game, analysis)).toEqual([['hanging-piece']])
    expect(deps.tagGame).toHaveBeenCalledTimes(1)

    expect(cache.puzzlesOf(game, analysis)).toHaveLength(1)
    expect(cache.puzzlesOf(game, analysis)).toHaveLength(1)
    expect(deps.generatePuzzles).toHaveBeenCalledTimes(1)

    expect(cache.drillsOf(game, analysis)).toHaveLength(1)
    expect(cache.drillsOf(game, analysis)).toHaveLength(1)
    expect(deps.generateHangingDrills).toHaveBeenCalledTimes(1)

    expect(cache.endgamesOf(game, analysis)).toHaveLength(1)
    expect(cache.endgamesOf(game, analysis)).toHaveLength(1)
    expect(deps.blownEndgames).toHaveBeenCalledTimes(1)

    expect(cache.principlesOf(game)).toHaveLength(1)
    expect(cache.principlesOf(game)).toHaveLength(1)
    expect(deps.checkPrinciples).toHaveBeenCalledTimes(1)

    expect(cache.accuracyOf(analysis)).toEqual({ white: 82.5, black: 74.0 })
    expect(cache.accuracyOf(analysis)).toEqual({ white: 82.5, black: 74.0 })
    expect(deps.gameAccuracy).toHaveBeenCalledTimes(1)

    expect(cache.diagnosisOf(game, analysis).hungTotal).toBe(1)
    expect(cache.diagnosisOf(game, analysis).hungTotal).toBe(1)
    expect(deps.diagnoseGame).toHaveBeenCalledTimes(1)
    expect(deps.buildReplay).toHaveBeenCalledTimes(1)
  })

  it('recomputes analysis-derived data when analyzedAt/version/depth changes without reparsing PGN', () => {
    const deps = makeMockDeps()
    const cache = createDerivedCache(deps)
    const game = makeGame('g1')
    const a1 = makeAnalysis('g1', { analyzedAt: 1000 })
    const a2 = makeAnalysis('g1', { analyzedAt: 2000 })

    cache.motifsOf(game, a1)
    cache.puzzlesOf(game, a1)
    cache.drillsOf(game, a1)
    cache.endgamesOf(game, a1)
    cache.principlesOf(game)
    cache.accuracyOf(a1)
    cache.diagnosisOf(game, a1)

    cache.motifsOf(game, a2)
    cache.puzzlesOf(game, a2)
    cache.drillsOf(game, a2)
    cache.endgamesOf(game, a2)
    cache.principlesOf(game)
    cache.accuracyOf(a2)
    cache.diagnosisOf(game, a2)

    expect(deps.buildReplay).toHaveBeenCalledTimes(1)
    expect(deps.checkPrinciples).toHaveBeenCalledTimes(1)
    expect(deps.tagGame).toHaveBeenCalledTimes(2)
    expect(deps.generatePuzzles).toHaveBeenCalledTimes(2)
    expect(deps.generateHangingDrills).toHaveBeenCalledTimes(2)
    expect(deps.blownEndgames).toHaveBeenCalledTimes(2)
    expect(deps.gameAccuracy).toHaveBeenCalledTimes(2)
    expect(deps.diagnoseGame).toHaveBeenCalledTimes(2)

    // Changing depth or version also invalidates analysis-derived fields without reparsing PGN.
    cache.accuracyOf(makeAnalysis('g1', { analyzedAt: 2000, depth: 16 }))
    cache.motifsOf(game, makeAnalysis('g1', { analyzedAt: 2000, version: 2 }))
    expect(deps.buildReplay).toHaveBeenCalledTimes(1)
    expect(deps.gameAccuracy).toHaveBeenCalledTimes(3)
    expect(deps.tagGame).toHaveBeenCalledTimes(3)
  })

  it('preserves cached accuracy when replay/motifs are requested after accuracyOf', () => {
    const deps = makeMockDeps()
    const cache = createDerivedCache(deps)
    const game = makeGame('g1')
    const analysis = makeAnalysis('g1')

    expect(cache.accuracyOf(analysis)).toEqual({ white: 82.5, black: 74.0 })
    cache.motifsOf(game, analysis)
    expect(cache.accuracyOf(analysis)).toEqual({ white: 82.5, black: 74.0 })
    expect(deps.gameAccuracy).toHaveBeenCalledTimes(1)
  })

  it('resets all cached fields when PGN changes', () => {
    const deps = makeMockDeps()
    const cache = createDerivedCache(deps)
    const g1 = makeGame('g1', 'pgn-v1')
    const g2 = makeGame('g1', 'pgn-v2')
    const analysis = makeAnalysis('g1')

    cache.motifsOf(g1, analysis)
    cache.principlesOf(g1)
    cache.accuracyOf(analysis)
    cache.diagnosisOf(g1, analysis)

    cache.motifsOf(g2, analysis)
    cache.principlesOf(g2)
    cache.accuracyOf(analysis)
    cache.diagnosisOf(g2, analysis)

    expect(deps.buildReplay).toHaveBeenCalledTimes(2)
    expect(deps.tagGame).toHaveBeenCalledTimes(2)
    expect(deps.checkPrinciples).toHaveBeenCalledTimes(2)
    expect(deps.gameAccuracy).toHaveBeenCalledTimes(2)
    expect(deps.diagnoseGame).toHaveBeenCalledTimes(2)
  })

  it('caches null when buildReplay throws and does not retry', () => {
    const deps = makeMockDeps()
    const cache = createDerivedCache(deps)
    const bad = makeGame('bad', 'BAD')
    const analysis = makeAnalysis('bad')

    expect(cache.replayOf(bad)).toBeNull()
    expect(cache.replayOf(bad)).toBeNull()
    expect(cache.motifsOf(bad, analysis)).toEqual([])
    expect(cache.puzzlesOf(bad, analysis)).toEqual([])
    expect(cache.drillsOf(bad, analysis)).toEqual([])
    expect(cache.endgamesOf(bad, analysis)).toEqual([])
    expect(cache.principlesOf(bad)).toBeNull()
    expect(cache.diagnosisOf(bad, analysis)).toMatchObject({ hungTotal: 0, totalErrors: 1 })
    expect(cache.diagnosisOf(bad, analysis)).toMatchObject({ hungTotal: 0, totalErrors: 1 })

    expect(deps.buildReplay).toHaveBeenCalledTimes(1)
    expect(deps.tagGame).not.toHaveBeenCalled()
    expect(deps.generatePuzzles).not.toHaveBeenCalled()
    expect(deps.checkPrinciples).not.toHaveBeenCalled()
    expect(deps.diagnoseGame).toHaveBeenCalledTimes(1)
    expect(deps.diagnoseGame).toHaveBeenCalledWith(bad, analysis, null)
  })

  it('evicts the oldest replay when maxReplays is exceeded while keeping small outputs', () => {
    const deps = makeMockDeps()
    const cache = createDerivedCache(deps, { maxReplays: 2, maxEntries: 10 })
    const g1 = makeGame('g1')
    const g2 = makeGame('g2')
    const g3 = makeGame('g3')
    const a1 = makeAnalysis('g1')
    const a2 = makeAnalysis('g2')
    const a3 = makeAnalysis('g3')

    cache.motifsOf(g1, a1)
    cache.diagnosisOf(g1, a1)
    cache.motifsOf(g2, a2)
    cache.motifsOf(g3, a3) // evicts g1's replay

    expect(deps.buildReplay).toHaveBeenCalledTimes(3)
    expect(deps.tagGame).toHaveBeenCalledTimes(3)
    expect(deps.diagnoseGame).toHaveBeenCalledTimes(1)

    // g1's motifs and diagnosis remain cached without reparsing replay!
    expect(cache.motifsOf(g1, a1)).toEqual([['hanging-piece']])
    expect(cache.diagnosisOf(g1, a1).hungTotal).toBe(1)
    expect(deps.buildReplay).toHaveBeenCalledTimes(3)
    expect(deps.tagGame).toHaveBeenCalledTimes(3)
    expect(deps.diagnoseGame).toHaveBeenCalledTimes(1)

    // Asking for g1's replay reparses it (since it was evicted).
    expect(cache.replayOf(g1)).toEqual({ startFen: 'fen:pgn-g1', moves: [] })
    expect(deps.buildReplay).toHaveBeenCalledTimes(4)
  })

  it('evicts oldest full entries when maxEntries is exceeded', () => {
    const deps = makeMockDeps()
    const cache = createDerivedCache(deps, { maxReplays: 5, maxEntries: 2 })
    const g1 = makeGame('g1')
    const g2 = makeGame('g2')
    const g3 = makeGame('g3')
    const a1 = makeAnalysis('g1')
    const a2 = makeAnalysis('g2')
    const a3 = makeAnalysis('g3')

    cache.motifsOf(g1, a1)
    cache.motifsOf(g2, a2)
    cache.motifsOf(g3, a3) // evicts g1 completely

    cache.motifsOf(g1, a1)
    expect(deps.tagGame).toHaveBeenCalledTimes(4)
    expect(deps.buildReplay).toHaveBeenCalledTimes(4)
  })

  it('clears all entries and replays on clear()', () => {
    const deps = makeMockDeps()
    const cache = createDerivedCache(deps)
    const g1 = makeGame('g1')
    const a1 = makeAnalysis('g1')

    cache.motifsOf(g1, a1)
    cache.accuracyOf(a1)
    cache.clear()

    cache.motifsOf(g1, a1)
    cache.accuracyOf(a1)
    expect(deps.buildReplay).toHaveBeenCalledTimes(2)
    expect(deps.tagGame).toHaveBeenCalledTimes(2)
    expect(deps.gameAccuracy).toHaveBeenCalledTimes(2)
  })

  it('returns independent array and object copies so caller mutations do not leak', () => {
    const deps = makeMockDeps()
    const cache = createDerivedCache(deps)
    const g1 = makeGame('g1')
    const a1 = makeAnalysis('g1')

    const m1 = cache.motifsOf(g1, a1)
    m1[0]!.push('missed-mate')
    m1.push(['time-pressure'])
    expect(cache.motifsOf(g1, a1)).toEqual([['hanging-piece']])

    const p1 = cache.puzzlesOf(g1, a1)
    p1.pop()
    expect(cache.puzzlesOf(g1, a1)).toHaveLength(1)

    const d1 = cache.drillsOf(g1, a1)
    d1.pop()
    expect(cache.drillsOf(g1, a1)).toHaveLength(1)

    const e1 = cache.endgamesOf(g1, a1)
    e1.pop()
    expect(cache.endgamesOf(g1, a1)).toHaveLength(1)

    const pr1 = cache.principlesOf(g1)!
    pr1.pop()
    expect(cache.principlesOf(g1)).toHaveLength(1)

    const acc1 = cache.accuracyOf(a1)
    acc1.white = 0
    expect(cache.accuracyOf(a1).white).toBe(82.5)

    const diag1 = cache.diagnosisOf(g1, a1)
    diag1.hungTotal = 99
    diag1.hungPieces.n = 99
    diag1.errors['1-5'] = 99
    diag1.blunders['1-5'] = 99
    const diag2 = cache.diagnosisOf(g1, a1)
    expect(diag2.hungTotal).toBe(1)
    expect(diag2.hungPieces.n).toBe(1)
    expect(diag2.errors['1-5']).toBe(1)
    expect(diag2.blunders['1-5']).toBe(1)
  })

  it('treats a throwing derivation as empty instead of failing the caller', () => {
    const boom = () => {
      throw new Error('broken analysis')
    }
    const deps: DerivedCacheDeps = {
      ...makeMockDeps(),
      tagGame: boom,
      generatePuzzles: boom,
      generateHangingDrills: boom,
      blownEndgames: boom,
      checkPrinciples: boom,
      gameAccuracy: boom,
      diagnoseGame: boom,
    }
    const cache = createDerivedCache(deps)
    const game = makeGame('g1')
    const analysis = makeAnalysis('g1')

    expect(cache.motifsOf(game, analysis)).toEqual([])
    expect(cache.puzzlesOf(game, analysis)).toEqual([])
    expect(cache.drillsOf(game, analysis)).toEqual([])
    expect(cache.endgamesOf(game, analysis)).toEqual([])
    expect(cache.principlesOf(game)).toBeNull()
    expect(cache.accuracyOf(analysis)).toEqual({ white: null, black: null })
    expect(cache.diagnosisOf(game, analysis)).toMatchObject({
      hungTotal: 0,
      totalErrors: 0,
      replyKey: null,
      outcome: 'win',
    })
  })

  it('smoke-tests real buildReplay and checkPrinciples with fixture games', () => {
    const realBuildReplay = vi.fn<DerivedCacheDeps['buildReplay']>(buildReplay)
    const realCheckPrinciples = vi.fn<DerivedCacheDeps['checkPrinciples']>(checkPrinciples)
    const deps = {
      ...makeMockDeps(),
      buildReplay: realBuildReplay,
      checkPrinciples: realCheckPrinciples,
    }
    const cache = createDerivedCache(deps)
    const games = fixtureGames
      .map((raw) => normalizeGame(raw, OWNER))
      .filter((g): g is Game => g !== null)
    expect(games.length).toBeGreaterThan(0)

    const firstPass = games.map((g) => ({
      id: g.id,
      moves: cache.replayOf(g)?.moves.length ?? null,
      warnings: cache.principlesOf(g),
    }))
    const secondPass = games.map((g) => ({
      id: g.id,
      moves: cache.replayOf(g)?.moves.length ?? null,
      warnings: cache.principlesOf(g),
    }))

    expect(secondPass).toEqual(firstPass)
    expect(realBuildReplay).toHaveBeenCalledTimes(games.length)
    expect(realCheckPrinciples).toHaveBeenCalledTimes(
      firstPass.filter((r) => r.moves !== null).length,
    )
  })

  it('supports peekDiagnosis and primeDiagnosis without building replays or recomputing', () => {
    const deps = makeMockDeps()
    const cache = createDerivedCache(deps)
    const g1 = makeGame('g1')
    const a1 = makeAnalysis('g1', { analyzedAt: 1000, version: 1, depth: 12 })

    expect(cache.peekDiagnosis(g1, a1)).toBeUndefined()
    expect(deps.diagnoseGame).not.toHaveBeenCalled()
    expect(deps.buildReplay).not.toHaveBeenCalled()

    const computed = cache.diagnosisOf(g1, a1)
    expect(cache.peekDiagnosis(g1, a1)).toEqual(computed)
    expect(deps.diagnoseGame).toHaveBeenCalledTimes(1)

    const g2 = makeGame('g2')
    const a2 = makeAnalysis('g2', { analyzedAt: 2000, version: 1, depth: 12 })
    const primed: GameDiagnosis = {
      hungPieces: { q: 1, r: 0, b: 0, n: 0 },
      hungTotal: 1,
      errors: { '1-5': 0, '6-10': 1, '11-20': 0, '21+': 0 },
      blunders: { '1-5': 0, '6-10': 1, '11-20': 0, '21+': 0 },
      totalErrors: 1,
      gameBlunders: 1,
      replyKey: 'e4-d5',
      outcome: 'loss',
    }
    cache.primeDiagnosis(g2, a2, primed)
    primed.hungTotal = 99
    primed.hungPieces.q = 99

    const fromCache = cache.diagnosisOf(g2, a2)
    expect(fromCache.hungTotal).toBe(1)
    expect(fromCache.hungPieces.q).toBe(1)
    expect(deps.diagnoseGame).toHaveBeenCalledTimes(1)
    expect(deps.buildReplay).toHaveBeenCalledTimes(1)

    fromCache.hungTotal = 77
    expect(cache.peekDiagnosis(g2, a2)?.hungTotal).toBe(1)

    // Analysis key or game changes invalidate peekDiagnosis.
    expect(cache.peekDiagnosis(g2, makeAnalysis('g2', { analyzedAt: 3000 }))).toBeUndefined()
    expect(
      cache.peekDiagnosis(g1, makeAnalysis('g1', { analyzedAt: 1000, depth: 16 })),
    ).toBeUndefined()
    expect(cache.peekDiagnosis(makeGame('g1', 'pgn-changed'), a1)).toBeUndefined()
  })
})
