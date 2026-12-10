import type { PositionRequest } from '../core/analysis/analyzeGame'
import type { PositionEval } from '../core/analysis/types'
import { goCommand, parseBestMove, parseInfoLine, positionCommand, type InfoLine } from './uci'

/** A UCI engine process: a Web Worker in the browser, the npm module in tests. */
export interface EngineTransport {
  send(command: string): void
  onLine(listener: (line: string) => void): void
  onError?(listener: (error: Error) => void): void
  terminate(): void
}

export type EnginePriority = 'interactive' | 'background'

export interface SearchOptions {
  depth: number
  priority?: EnginePriority
  /** Optional wall-clock cap in ms (`go depth N movetime M`). */
  maxTimeMs?: number
}

export interface MultiPvSearchOptions {
  depth: number
  multiPv: number
  signal?: AbortSignal
  priority?: EnginePriority
  /** Optional wall-clock cap in ms (`go depth N movetime M`). */
  maxTimeMs?: number
}

type QueueLane = 'init' | EnginePriority

type Waiter = {
  onLine: (line: string) => boolean
  reject: (error: Error) => void
}

type QueueEntry = {
  task: () => Promise<unknown>
  resolve: (value: unknown) => void
  reject: (error: unknown) => void
  cleanup?: () => void
}

/**
 * Talks UCI to one engine. Commands run one at a time via a two-lane queue (`interactive` ahead
 * of `background`, FIFO within each lane, and `init` always first) without interrupting an active
 * search.
 */
export class UciEngine {
  private waiter: Waiter | null = null
  private running = false
  private readonly initQueue: QueueEntry[] = []
  private readonly interactiveQueue: QueueEntry[] = []
  private readonly backgroundQueue: QueueEntry[] = []
  private failure: Error | null = null
  private readonly transport: EngineTransport

  constructor(transport: EngineTransport) {
    this.transport = transport
    transport.onLine((line) => {
      if (this.waiter?.onLine(line)) this.waiter = null
    })
    transport.onError?.((error) => {
      this.fail(error)
    })
  }

  /** Starts UCI mode and waits until the engine is ready. */
  init(options: Record<string, string | number> = {}): Promise<void> {
    return this.enqueue(async () => {
      await this.request('uci', (line) => line === 'uciok')
      for (const [name, value] of Object.entries(options)) {
        this.transport.send(`setoption name ${name} value ${value}`)
      }
      await this.request('isready', (line) => line === 'readyok')
    }, 'init')
  }

  /** Tells the engine a new game starts, so old hash entries do not leak in. */
  newGame(): Promise<void> {
    return this.enqueue(async () => {
      this.transport.send('ucinewgame')
      await this.request('isready', (line) => line === 'readyok')
    }, 'background')
  }

  /** Searches one position to a fixed depth. The score is for the side to move. */
  evaluate(
    position: PositionRequest,
    { depth, priority = 'background', maxTimeMs }: SearchOptions,
  ): Promise<PositionEval> {
    return this.enqueue(async () => {
      this.transport.send(positionCommand(position.startFen, position.moves))
      let last: InfoLine | null = null
      let bestMove: string | null = null
      await this.request(goCommand(depth, maxTimeMs), (line) => {
        const info = parseInfoLine(line)
        if (info && info.multipv === 1 && !info.bound) last = info
        const best = parseBestMove(line)
        if (best) bestMove = best.bestMove
        return best !== null
      })
      const final = last as InfoLine | null
      if (!final) throw new Error(`Engine gave no score for ${position.fen}`)
      return { score: final.score, bestMove, pv: final.pv, depth: final.depth }
    }, priority)
  }

  /**
   * Searches the top `multiPv` candidate moves at `depth` for sparring bots and live explore mode.
   * Restores `MultiPV 1` inside the same queued turn so standard `evaluate()` calls stay unaffected.
   * When `signal` aborts, queued searches skip immediately and an active search stops cleanly via UCI `stop`.
   */
  evaluateMultiPv(
    position: PositionRequest,
    { depth, multiPv, signal, priority = 'background', maxTimeMs }: MultiPvSearchOptions,
  ): Promise<PositionEval[]> {
    if (signal?.aborted) return Promise.reject(abortError())
    const count = Math.max(1, Math.min(8, multiPv))
    return this.enqueue(
      async () => {
        if (signal?.aborted) throw abortError()
        this.transport.send(`setoption name MultiPV value ${count}`)
        await this.request('isready', (line) => line === 'readyok')
        let searching = false
        const onAbort = () => {
          if (searching) {
            searching = false
            this.transport.send('stop')
          }
        }
        signal?.addEventListener('abort', onAbort, { once: true })
        try {
          if (signal?.aborted) throw abortError()
          this.transport.send(positionCommand(position.startFen, position.moves))
          const byPv = new Map<number, InfoLine>()
          searching = true
          await this.request(goCommand(depth, maxTimeMs), (line) => {
            const info = parseInfoLine(line)
            if (info && !info.bound && info.pv[0]) {
              const prev = byPv.get(info.multipv)
              if (!prev || info.depth >= prev.depth) byPv.set(info.multipv, info)
            }
            return parseBestMove(line) !== null
          })
          searching = false
          if (signal?.aborted) throw abortError()
          return [...byPv.entries()]
            .sort((a, b) => a[0] - b[0])
            .map(([, info]) => ({
              score: info.score,
              bestMove: info.pv[0] ?? null,
              pv: info.pv,
              depth: info.depth,
            }))
        } finally {
          searching = false
          signal?.removeEventListener('abort', onAbort)
          if (!this.failure) {
            this.transport.send('setoption name MultiPV value 1')
            await this.request('isready', (line) => line === 'readyok')
          }
        }
      },
      priority,
      signal,
    )
  }

  terminate(): void {
    this.transport.terminate()
    this.fail(this.failure ?? new Error('Engine terminated'))
  }

  private queueFor(lane: QueueLane): QueueEntry[] {
    if (lane === 'init') return this.initQueue
    return lane === 'interactive' ? this.interactiveQueue : this.backgroundQueue
  }

  private shiftNext(): QueueEntry | undefined {
    return this.initQueue.shift() ?? this.interactiveQueue.shift() ?? this.backgroundQueue.shift()
  }

  private enqueue<T>(
    task: () => Promise<T>,
    lane: QueueLane = 'background',
    signal?: AbortSignal,
  ): Promise<T> {
    if (signal?.aborted) return Promise.reject(abortError())
    if (this.failure) return Promise.reject(this.failure)

    return new Promise<T>((resolve, reject) => {
      const target = this.queueFor(lane)
      const entry: QueueEntry = {
        task,
        resolve: (value) => resolve(value as T),
        reject,
      }

      if (signal) {
        const onAbort = () => {
          const index = target.indexOf(entry)
          if (index !== -1) {
            target.splice(index, 1)
            entry.cleanup = undefined
            reject(abortError())
          }
        }
        signal.addEventListener('abort', onAbort, { once: true })
        entry.cleanup = () => {
          signal.removeEventListener('abort', onAbort)
          entry.cleanup = undefined
        }
      }

      target.push(entry)
      this.drain()
    })
  }

  private drain(): void {
    if (this.running) return
    const next = this.shiftNext()
    if (!next) return
    next.cleanup?.()
    this.running = true
    void this.runEntry(next)
  }

  private async runEntry(entry: QueueEntry): Promise<void> {
    try {
      await Promise.resolve()
      if (this.failure) throw this.failure
      const value = await entry.task()
      entry.resolve(value)
    } catch (err) {
      entry.reject(err)
    } finally {
      this.running = false
      this.drain()
    }
  }

  private fail(error: Error): void {
    this.failure = error
    const waiter = this.waiter
    this.waiter = null
    waiter?.reject(error)
    this.rejectQueued(this.initQueue, error)
    this.rejectQueued(this.interactiveQueue, error)
    this.rejectQueued(this.backgroundQueue, error)
  }

  private rejectQueued(queue: QueueEntry[], error: Error): void {
    const entries = queue.splice(0)
    for (const entry of entries) {
      entry.cleanup?.()
      entry.reject(error)
    }
  }

  /** Sends `command` and resolves on the first line for which `done` returns true. */
  private request(command: string, done: (line: string) => boolean): Promise<void> {
    if (this.failure) return Promise.reject(this.failure)
    return new Promise<void>((resolve, reject) => {
      this.waiter = {
        onLine: (line) => {
          if (!done(line)) return false
          resolve()
          return true
        },
        reject,
      }
      try {
        this.transport.send(command)
      } catch (err) {
        this.waiter = null
        reject(err instanceof Error ? err : new Error(String(err)))
      }
    })
  }
}

function abortError(): Error {
  const err = new Error('Aborted')
  err.name = 'AbortError'
  return err
}
