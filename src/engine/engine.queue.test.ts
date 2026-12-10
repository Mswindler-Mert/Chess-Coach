import { describe, expect, it } from 'vitest'
import type { PositionRequest } from '../core/analysis/analyzeGame'
import { UciEngine, type EngineTransport } from './engine'

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

function pos(move: string): PositionRequest {
  return { startFen: START_FEN, moves: [move], fen: `${START_FEN}#${move}` }
}

function createFakeTransport(options?: { manualReady?: boolean }) {
  let lineListener: (line: string) => void = () => {}
  let errorListener: (error: Error) => void = () => {}
  let terminated = false
  const sent: string[] = []
  const goCommands: string[] = []
  const goPositions: string[] = []
  let lastPosition = ''
  let pendingGoWaiters: Array<() => void> = []
  let pendingReadyCount = 0

  const notifyGoWaiters = () => {
    const waiters = pendingGoWaiters
    pendingGoWaiters = []
    for (const wake of waiters) wake()
  }

  const transport: EngineTransport = {
    send(command) {
      sent.push(command)
      if (command.startsWith('position ')) {
        lastPosition = command
      } else if (command === 'uci') {
        lineListener('uciok')
      } else if (command === 'isready') {
        if (options?.manualReady) {
          pendingReadyCount++
        } else {
          lineListener('readyok')
        }
      } else if (command.startsWith('go ')) {
        goCommands.push(command)
        goPositions.push(lastPosition)
        notifyGoWaiters()
      }
    },
    onLine(listener) {
      lineListener = listener
    },
    onError(listener) {
      errorListener = listener
    },
    terminate() {
      terminated = true
    },
  }

  async function waitForGoCount(count: number): Promise<void> {
    while (goCommands.length < count) {
      await new Promise<void>((resolve) => {
        pendingGoWaiters.push(resolve)
      })
    }
  }

  function completeSearch(
    lines: string[] = ['info depth 1 score cp 10 pv e2e4', 'bestmove e2e4'],
  ): void {
    for (const line of lines) lineListener(line)
  }

  function releaseReady(): void {
    if (pendingReadyCount <= 0) throw new Error('No pending isready')
    pendingReadyCount--
    lineListener('readyok')
  }

  function emitError(error: Error): void {
    errorListener(error)
  }

  return {
    transport,
    sent,
    goCommands,
    goPositions,
    waitForGoCount,
    completeSearch,
    releaseReady,
    emitError,
    isTerminated: () => terminated,
  }
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

describe('UciEngine priority queue', () => {
  it('runs interactive C ahead of queued background B without interrupting active background A', async () => {
    const fake = createFakeTransport()
    const engine = new UciEngine(fake.transport)
    await engine.init()

    const order: string[] = []
    const a = engine.evaluate(pos('a2a3'), { depth: 4 }).then(() => order.push('A'))
    await fake.waitForGoCount(1)

    const b = engine.evaluate(pos('b2b3'), { depth: 4 }).then(() => order.push('B'))
    const c = engine
      .evaluate(pos('c2c3'), { depth: 4, priority: 'interactive' })
      .then(() => order.push('C'))

    // Active search A is not interrupted with UCI stop.
    expect(fake.sent).not.toContain('stop')
    expect(fake.goPositions).toEqual([`position fen ${START_FEN} moves a2a3`])

    fake.completeSearch()
    await a
    await fake.waitForGoCount(2)
    expect(fake.goPositions[1]).toBe(`position fen ${START_FEN} moves c2c3`)

    fake.completeSearch()
    await c
    await fake.waitForGoCount(3)
    expect(fake.goPositions[2]).toBe(`position fen ${START_FEN} moves b2b3`)

    fake.completeSearch()
    await b

    expect(order).toEqual(['A', 'C', 'B'])
    expect(fake.sent).not.toContain('stop')
  })

  it('keeps FIFO order within interactive and background lanes', async () => {
    const fake = createFakeTransport()
    const engine = new UciEngine(fake.transport)
    await engine.init()

    const order: string[] = []
    const active = engine.evaluate(pos('a2a3'), { depth: 4 }).then(() => order.push('A'))
    await fake.waitForGoCount(1)

    const bg1 = engine.evaluate(pos('b2b3'), { depth: 4 }).then(() => order.push('B1'))
    const int1 = engine
      .evaluate(pos('c2c3'), { depth: 4, priority: 'interactive' })
      .then(() => order.push('I1'))
    const bg2 = engine.evaluate(pos('d2d3'), { depth: 4 }).then(() => order.push('B2'))
    const int2 = engine
      .evaluate(pos('e2e3'), { depth: 4, priority: 'interactive' })
      .then(() => order.push('I2'))

    for (let i = 1; i <= 5; i++) {
      await fake.waitForGoCount(i)
      fake.completeSearch()
    }
    await Promise.all([active, bg1, bg2, int1, int2])

    expect(order).toEqual(['A', 'I1', 'I2', 'B1', 'B2'])
  })

  it('always runs init() before queued interactive and background tasks', async () => {
    const fake = createFakeTransport()
    const engine = new UciEngine(fake.transport)

    const order: string[] = []
    const a = engine.evaluate(pos('a2a3'), { depth: 4 }).then(() => order.push('A'))
    await fake.waitForGoCount(1)

    const bg = engine.evaluate(pos('b2b3'), { depth: 4 }).then(() => order.push('BG'))
    const inter = engine
      .evaluate(pos('c2c3'), { depth: 4, priority: 'interactive' })
      .then(() => order.push('INT'))
    const init = engine.init({ Hash: 16 }).then(() => order.push('INIT'))

    fake.completeSearch()
    await a
    await init
    await fake.waitForGoCount(2)
    fake.completeSearch()
    await inter
    await fake.waitForGoCount(3)
    fake.completeSearch()
    await bg

    expect(order).toEqual(['A', 'INIT', 'INT', 'BG'])
  })

  it('keeps evaluateMultiPv atomic from setoption MultiPV through restoring MultiPV 1', async () => {
    const fake = createFakeTransport({ manualReady: true })
    const engine = new UciEngine(fake.transport)

    const initPromise = engine.init()
    await flushMicrotasks()
    fake.releaseReady()
    await initPromise

    const multiPromise = engine.evaluateMultiPv(pos('e2e4'), {
      depth: 6,
      multiPv: 3,
      priority: 'background',
    })
    await flushMicrotasks()

    // While evaluateMultiPv is paused waiting for the first isready, queue an interactive search.
    const interPromise = engine.evaluate(pos('d2d4'), { depth: 4, priority: 'interactive' })
    await flushMicrotasks()

    expect(fake.sent.slice(-2)).toEqual(['setoption name MultiPV value 3', 'isready'])
    expect(fake.goCommands).toHaveLength(0)

    // Unblock first isready -> multiPv sends position + go.
    fake.releaseReady()
    await fake.waitForGoCount(1)
    expect(fake.goPositions).toEqual([`position fen ${START_FEN} moves e2e4`])

    // Finish search -> multiPv must restore MultiPV 1 + isready BEFORE interactive runs.
    fake.completeSearch([
      'info depth 6 multipv 1 score cp 20 pv e7e5',
      'info depth 6 multipv 2 score cp 15 pv c7c5',
      'bestmove e7e5',
    ])
    await flushMicrotasks()

    expect(fake.sent.slice(-2)).toEqual(['setoption name MultiPV value 1', 'isready'])
    expect(fake.goCommands).toHaveLength(1)

    // Only after restoring MultiPV 1 completes does the interactive search send position + go.
    fake.releaseReady()
    const multiResult = await multiPromise
    expect(multiResult).toHaveLength(2)

    await fake.waitForGoCount(2)
    expect(fake.goPositions[1]).toBe(`position fen ${START_FEN} moves d2d4`)

    const multiSetIdx = fake.sent.indexOf('setoption name MultiPV value 3')
    const multiRestoreIdx = fake.sent.indexOf('setoption name MultiPV value 1')
    const interPosIdx = fake.sent.indexOf(`position fen ${START_FEN} moves d2d4`)
    expect(multiSetIdx).toBeGreaterThan(-1)
    expect(multiRestoreIdx).toBeGreaterThan(multiSetIdx)
    expect(interPosIdx).toBeGreaterThan(multiRestoreIdx)

    fake.completeSearch()
    await interPromise
  })

  it('rejects a queued evaluateMultiPv immediately on abort without sending any UCI command', async () => {
    const fake = createFakeTransport()
    const engine = new UciEngine(fake.transport)
    await engine.init()

    const active = engine.evaluate(pos('a2a3'), { depth: 4 })
    await fake.waitForGoCount(1)

    const controller = new AbortController()
    const queuedMulti = engine.evaluateMultiPv(pos('e2e4'), {
      depth: 8,
      multiPv: 3,
      signal: controller.signal,
      priority: 'interactive',
    })
    const after = engine.evaluate(pos('b2b3'), { depth: 4 })

    // Abort while A is still running: queuedMulti rejects immediately without waiting for A.
    controller.abort()
    await expect(queuedMulti).rejects.toMatchObject({ name: 'AbortError' })
    expect(fake.sent).not.toContain('setoption name MultiPV value 3')
    expect(fake.goPositions).toEqual([`position fen ${START_FEN} moves a2a3`])

    // Finish A -> B runs next; aborted multiPv never sends position or go.
    fake.completeSearch()
    await active
    await fake.waitForGoCount(2)
    expect(fake.goPositions).toEqual([
      `position fen ${START_FEN} moves a2a3`,
      `position fen ${START_FEN} moves b2b3`,
    ])

    fake.completeSearch()
    await after
    expect(fake.sent).not.toContain('setoption name MultiPV value 3')
  })

  it('does not block later tasks when one task fails, and rejects all tasks after a transport error', async () => {
    const fake = createFakeTransport()
    const engine = new UciEngine(fake.transport)
    await engine.init()

    const bad = engine.evaluate(pos('a2a3'), { depth: 4 })
    await fake.waitForGoCount(1)
    const good = engine.evaluate(pos('b2b3'), { depth: 4, priority: 'interactive' })

    // Missing info line causes bad evaluation to reject.
    fake.completeSearch(['bestmove (none)'])
    await expect(bad).rejects.toThrow(/Engine gave no score/)

    // Next queued task still runs and resolves.
    await fake.waitForGoCount(2)
    fake.completeSearch(['info depth 4 score cp 42 pv d7d5', 'bestmove d7d5'])
    const goodResult = await good
    expect(goodResult.bestMove).toBe('d7d5')
    expect(goodResult.score).toEqual({ type: 'cp', value: 42 })

    // Transport error rejects active, queued (both lanes), and subsequent tasks.
    const inFlight = engine.evaluate(pos('c2c3'), { depth: 4 })
    await fake.waitForGoCount(3)
    const queuedBg = engine.evaluate(pos('d2d3'), { depth: 4 })
    const queuedInter = engine.evaluate(pos('e2e3'), { depth: 4, priority: 'interactive' })

    const crash = new Error('Worker crashed')
    fake.emitError(crash)

    await expect(inFlight).rejects.toBe(crash)
    await expect(queuedBg).rejects.toBe(crash)
    await expect(queuedInter).rejects.toBe(crash)
    await expect(engine.evaluate(pos('f2f3'), { depth: 4 })).rejects.toBe(crash)
    await expect(
      engine.evaluateMultiPv(pos('g2g3'), { depth: 4, multiPv: 2, priority: 'interactive' }),
    ).rejects.toBe(crash)
  })

  it('sends go depth N without maxTimeMs and go depth N movetime M with maxTimeMs', async () => {
    const fake = createFakeTransport()
    const engine = new UciEngine(fake.transport)
    await engine.init()

    const evalNoCap = engine.evaluate(pos('a2a3'), { depth: 12 })
    await fake.waitForGoCount(1)
    expect(fake.goCommands[0]).toBe('go depth 12')
    fake.completeSearch()
    await evalNoCap

    const evalCapped = engine.evaluate(pos('b2b3'), {
      depth: 12,
      priority: 'interactive',
      maxTimeMs: 1500,
    })
    await fake.waitForGoCount(2)
    expect(fake.goCommands[1]).toBe('go depth 12 movetime 1500')
    fake.completeSearch()
    await evalCapped

    const multiNoCap = engine.evaluateMultiPv(pos('c2c3'), { depth: 10, multiPv: 3 })
    await fake.waitForGoCount(3)
    expect(fake.goCommands[2]).toBe('go depth 10')
    fake.completeSearch(['info depth 10 multipv 1 score cp 10 pv e7e5', 'bestmove e7e5'])
    await multiNoCap

    const multiCapped = engine.evaluateMultiPv(pos('d2d3'), {
      depth: 9,
      multiPv: 5,
      priority: 'interactive',
      maxTimeMs: 1500,
    })
    await fake.waitForGoCount(4)
    expect(fake.goCommands[3]).toBe('go depth 9 movetime 1500')
    fake.completeSearch(['info depth 7 multipv 1 score cp 12 pv d7d5', 'bestmove d7d5'])
    const res = await multiCapped
    expect(res[0]?.depth).toBe(7)
  })
})
