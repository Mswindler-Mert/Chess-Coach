interface SchedulerGlobal {
  scheduler?: {
    yield?: () => Promise<void>
  }
}

function createAbortError(): Error {
  const error = new Error('Operation aborted')
  error.name = 'AbortError'
  return error
}

/** Returns true for AbortError instances (both Error and DOMException). */
export function isAbortError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === 'object' &&
    'name' in error &&
    (error as { name: unknown }).name === 'AbortError'
  )
}

/** Throws an AbortError if `signal` has already been aborted. */
export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw createAbortError()
}

/**
 * Yields control back to the event loop so pending user input and worker messages can run.
 * Prefers `scheduler.yield()`, falls back to a MessageChannel macrotask, then `setTimeout(0)`.
 */
export function yieldToMain(): Promise<void> {
  const sched = (globalThis as SchedulerGlobal).scheduler
  if (typeof sched?.yield === 'function') {
    return sched.yield()
  }
  if (typeof MessageChannel !== 'undefined') {
    return new Promise<void>((resolve) => {
      const channel = new MessageChannel()
      channel.port1.onmessage = () => {
        channel.port1.close()
        channel.port2.close()
        resolve()
      }
      channel.port2.postMessage(undefined)
    })
  }
  return new Promise<void>((resolve) => setTimeout(resolve, 0))
}

export interface ChunkedOptions {
  signal?: AbortSignal
  /** Max time slice before yielding to the main thread (ms). Default: 8. */
  budgetMs?: number
  now?: () => number
  yieldFn?: () => Promise<void>
}

const DEFAULT_BUDGET_MS = 8

function defaultNow(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

/**
 * Processes `items` sequentially, yielding whenever a synchronous slice exceeds `budgetMs`.
 * Checks `signal` before every item and after every yield; throws an AbortError when cancelled.
 */
export async function forEachChunked<T>(
  items: readonly T[],
  fn: (item: T, index: number) => void,
  options?: ChunkedOptions,
): Promise<void> {
  const signal = options?.signal
  const budgetMs = options?.budgetMs ?? DEFAULT_BUDGET_MS
  const now = options?.now ?? defaultNow
  const yieldFn = options?.yieldFn ?? yieldToMain

  throwIfAborted(signal)
  let sliceStart = now()

  for (let i = 0; i < items.length; i++) {
    throwIfAborted(signal)
    if (i > 0 && now() - sliceStart >= budgetMs) {
      await yieldFn()
      throwIfAborted(signal)
      sliceStart = now()
    }
    fn(items[i] as T, i)
  }
}
