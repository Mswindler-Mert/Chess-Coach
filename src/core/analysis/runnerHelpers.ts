import { createTrailingThrottle, type ThrottleDeps } from '../util/throttle'

export const PROGRESS_THROTTLE_MS = 250

export interface RunnerCacheCheck {
  /** `gamesVersion()` recorded when `games` was loaded, or `null` if not loaded yet. */
  loadedVersion: number | null
  /** Current `gamesVersion()`. */
  currentVersion: number
  /** Cached games list, or `null` if not loaded yet. */
  games: readonly { id: string }[] | null
  /** Requested priority game id, if any. */
  priorityId?: string
}

/**
 * Decides whether the analysis runner needs to reload `games` and `analyzedGameIds` from storage
 * before planning the next game. Returns true on first load, whenever `gamesVersion()` changed,
 * or when a requested `priorityId` is absent from the cached list (e.g. a newly imported game).
 */
export function shouldReloadRunnerGames(check: RunnerCacheCheck): boolean {
  if (check.games === null || check.loadedVersion === null) return true
  if (check.loadedVersion !== check.currentVersion) return true
  if (check.priorityId !== undefined && !check.games.some((g) => g.id === check.priorityId)) {
    return true
  }
  return false
}

export interface ProgressThrottle {
  /** Reports progress for the current game (`done` out of `total` positions). */
  report(done: number, total: number): void
  /** Cancels any pending trailing emission. */
  cancel(): void
}

/**
 * Throttles per-position analysis progress updates to at most once per `intervalMs` (trailing),
 * while always emitting the first (`done <= 1`) and final (`done >= total`) position immediately.
 */
export function createProgressThrottle<TimerId = ReturnType<typeof setTimeout>>(
  emit: (done: number, total: number) => void,
  intervalMs = PROGRESS_THROTTLE_MS,
  deps?: ThrottleDeps<TimerId>,
): ProgressThrottle {
  let latestDone = 0
  let latestTotal = 0
  let hasEmitted = false
  let lastEmittedDone = -1

  const throttle = createTrailingThrottle(
    () => {
      if (hasEmitted && latestDone === lastEmittedDone) return
      hasEmitted = true
      lastEmittedDone = latestDone
      emit(latestDone, latestTotal)
    },
    intervalMs,
    deps,
  )

  return {
    report(done, total) {
      latestDone = done
      latestTotal = total
      throttle.trigger()
      if (done <= 1 || done >= total) {
        throttle.flush()
      }
    },
    cancel() {
      throttle.cancel()
    },
  }
}
