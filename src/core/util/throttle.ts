export interface TrailingThrottle {
  /** Schedules a trailing call at most once per `intervalMs`. */
  trigger(): void
  /** Fires immediately if there is an unsent trigger, cancelling any pending timer. */
  flush(): void
  /** Cancels any pending timer and discards unsent triggers. */
  cancel(): void
}

export interface ThrottleDeps<TimerId = ReturnType<typeof setTimeout>> {
  now?: () => number
  setTimer?: (callback: () => void, ms: number) => TimerId
  clearTimer?: (id: TimerId) => void
}

/**
 * Pure trailing-edge throttle with explicit flush and cancel.
 * While `trigger()` keeps arriving, `fn` runs at most once per `intervalMs`; calling `flush()`
 * runs `fn` right away if any trigger occurred since the last execution.
 */
export function createTrailingThrottle<TimerId = ReturnType<typeof setTimeout>>(
  fn: () => void,
  intervalMs: number,
  deps?: ThrottleDeps<TimerId>,
): TrailingThrottle {
  const now = deps?.now ?? (() => Date.now())
  const setTimer =
    deps?.setTimer ?? ((cb: () => void, ms: number) => setTimeout(cb, ms) as unknown as TimerId)
  const clearTimer =
    deps?.clearTimer ??
    ((id: TimerId) => clearTimeout(id as unknown as ReturnType<typeof setTimeout>))

  let timer: TimerId | null = null
  let pending = false
  let lastFiredAt: number | null = null

  const fire = () => {
    timer = null
    pending = false
    lastFiredAt = now()
    fn()
  }

  return {
    trigger() {
      pending = true
      if (timer !== null) return
      const elapsed = lastFiredAt === null ? null : now() - lastFiredAt
      const delay =
        elapsed !== null && elapsed >= 0 && elapsed < intervalMs ? intervalMs - elapsed : intervalMs
      timer = setTimer(fire, delay)
    },

    flush() {
      if (!pending) return
      if (timer !== null) {
        clearTimer(timer)
        timer = null
      }
      pending = false
      lastFiredAt = now()
      fn()
    },

    cancel() {
      if (timer !== null) {
        clearTimer(timer)
        timer = null
      }
      pending = false
    },
  }
}
