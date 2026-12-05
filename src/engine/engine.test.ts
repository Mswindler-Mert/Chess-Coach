import { createRequire } from 'node:module'
import { afterAll, describe, expect, it } from 'vitest'
import { fixtureGame, OWNER } from '../../tests/helpers'
import { analyzeGame } from '../core/analysis/analyzeGame'
import { tagGame } from '../core/analysis/motifs'
import { CURRICULUM } from '../core/endgames/curriculum'
import { normalizeGame, type Game } from '../core/games/model'
import { buildReplay } from '../core/games/replay'
import { UciEngine, type EngineTransport } from './engine'

// The real Stockfish build the app ships (lite, single-threaded WASM), run through Node.
interface NodeStockfish {
  processCommand(command: string): void
  listener?: (line: string) => void
  terminate(): void
}
const require = createRequire(import.meta.url)
const loadStockfish = require('stockfish') as (
  flavor: string,
  onMessage: (line: string) => void,
) => NodeStockfish

function nodeTransport(): EngineTransport {
  let listener: (line: string) => void = () => {}
  const engine = loadStockfish('lite-single', (line) => listener(line))
  return {
    send: (command) => engine.processCommand(command),
    onLine: (l) => {
      listener = l
    },
    terminate: () => engine.terminate(),
  }
}

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('UciEngine with Stockfish', { timeout: 60_000 }, () => {
  const engine = new UciEngine(nodeTransport())
  afterAll(() => engine.terminate())

  it('starts and evaluates the start position', async () => {
    await engine.init({ Hash: 16 })
    const result = await engine.evaluate(
      { startFen: START_FEN, moves: [], fen: START_FEN },
      { depth: 8 },
    )
    expect(result.depth).toBe(8)
    expect(result.score.type).toBe('cp')
    expect(Math.abs(result.score.value)).toBeLessThan(100)
    expect(result.bestMove).toMatch(/^[a-h][1-8][a-h][1-8]$/)
    expect(result.pv[0]).toBe(result.bestMove)
  })

  it('finds mate in one for the side to move', async () => {
    // Scholar's mate: white plays Qxf7#.
    const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'
    const result = await engine.evaluate({ startFen: fen, moves: [], fen }, { depth: 6 })
    expect(result.score).toEqual({ type: 'mate', value: 1 })
    expect(result.bestMove).toBe('h5f7')
  })

  it('queues concurrent requests', async () => {
    const position = { startFen: START_FEN, moves: ['e2e4'], fen: '' }
    const [a, b] = await Promise.all([
      engine.evaluate(position, { depth: 4 }),
      engine.evaluate({ ...position, moves: ['e2e4', 'e7e5'] }, { depth: 5 }),
    ])
    expect(a.depth).toBe(4)
    expect(b.depth).toBe(5)
  })

  it('evaluates multiple candidate moves with evaluateMultiPv and restores MultiPV 1', async () => {
    const candidates = await engine.evaluateMultiPv(
      { startFen: START_FEN, moves: [], fen: START_FEN },
      { depth: 6, multiPv: 4 },
    )
    expect(candidates).toHaveLength(4)
    const uniqueMoves = new Set(candidates.map((c) => c.bestMove))
    expect(uniqueMoves.size).toBe(4)

    // Subsequent normal evaluate() still works cleanly
    const single = await engine.evaluate(
      { startFen: START_FEN, moves: ['e2e4'], fen: '' },
      { depth: 5 },
    )
    expect(single.bestMove).toBeTruthy()
  })

  it('cancels queued and in-flight evaluateMultiPv calls via AbortSignal without breaking the engine', async () => {
    const preAborted = new AbortController()
    preAborted.abort()
    await expect(
      engine.evaluateMultiPv(
        { startFen: START_FEN, moves: [], fen: START_FEN },
        { depth: 10, multiPv: 3, signal: preAborted.signal },
      ),
    ).rejects.toMatchObject({ name: 'AbortError' })

    const inFlight = new AbortController()
    const search = engine.evaluateMultiPv(
      { startFen: START_FEN, moves: [], fen: START_FEN },
      { depth: 18, multiPv: 3, signal: inFlight.signal },
    )
    setTimeout(() => inFlight.abort(), 30)
    await expect(search).rejects.toMatchObject({ name: 'AbortError' })

    // Engine recovers immediately and evaluates the next position cleanly.
    const next = await engine.evaluateMultiPv(
      { startFen: START_FEN, moves: ['e2e4'], fen: '' },
      { depth: 6, multiPv: 3 },
    )
    expect(next).toHaveLength(3)
    expect(next[0]?.bestMove).toBeTruthy()
  })

  it('agrees with every endgame lesson’s goal', async () => {
    const verdicts: { id: string; fits: boolean; score: string }[] = []
    for (const lesson of CURRICULUM) {
      await engine.newGame()
      const { score } = await engine.evaluate(
        { startFen: lesson.fen, moves: [], fen: lesson.fen },
        { depth: 16 },
      )
      // The user is to move, so the score is the user's.
      const fits =
        lesson.goal === 'draw'
          ? score.type === 'cp' && Math.abs(score.value) <= 100
          : score.type === 'mate'
            ? score.value > 0
            : score.value >= 300
      verdicts.push({ id: lesson.id, fits, score: `${score.type} ${score.value}` })
    }
    expect(verdicts.filter((v) => !v.fits)).toEqual([])
  })

  it('analyses a real game and finds the losing side’s errors', async () => {
    // ce051fa6: the user (black) gets mated on move 10.
    const replay = buildReplay(fixtureGame('ce051fa6').pgn)
    await engine.newGame()
    const analysis = await analyzeGame(replay, (p) => engine.evaluate(p, { depth: 8 }))
    expect(analysis.positions).toHaveLength(replay.moves.length + 1)
    const black = analysis.summary.black
    expect(black.mistake + black.blunder).toBeGreaterThan(0)
    expect(analysis.moves.at(-1)?.winAfter).toBe(100)

    // 7… Qg5?? (ply 14) puts the queen where 8. Bxg5 takes it for free.
    const game = normalizeGame(fixtureGame('ce051fa6'), OWNER) as Game
    const tags = tagGame(game, replay, analysis)
    expect(analysis.moves[13]?.san).toBe('Qg5')
    expect(tags[13]).toContain('hanging-piece')
  })
})
