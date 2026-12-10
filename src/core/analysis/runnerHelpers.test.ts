import { describe, expect, it, vi } from 'vitest'
import {
  createProgressThrottle,
  PROGRESS_THROTTLE_MS,
  shouldReloadRunnerGames,
} from './runnerHelpers'

interface FakeClock {
  now: () => number
  setTimer: (cb: () => void, ms: number) => number
  clearTimer: (id: number) => void
  advance: (ms: number) => void
  activeTimers: () => number
}

function createFakeClock(): FakeClock {
  let time = 0
  let nextId = 1
  const timers = new Map<number, { at: number; cb: () => void }>()

  return {
    now: () => time,
    setTimer: (cb, ms) => {
      const id = nextId++
      timers.set(id, { at: time + ms, cb })
      return id
    },
    clearTimer: (id) => {
      timers.delete(id)
    },
    advance: (ms) => {
      const target = time + ms
      while (true) {
        let earliestId: number | null = null
        let earliestAt = Infinity
        for (const [id, entry] of timers) {
          if (entry.at <= target && entry.at < earliestAt) {
            earliestAt = entry.at
            earliestId = id
          }
        }
        if (earliestId === null) break
        const entry = timers.get(earliestId)!
        timers.delete(earliestId)
        time = entry.at
        entry.cb()
      }
      time = target
    },
    activeTimers: () => timers.size,
  }
}

describe('shouldReloadRunnerGames', () => {
  const games = [{ id: 'g1' }, { id: 'g2' }]

  it('requires reload on first run when games or loadedVersion is null', () => {
    expect(shouldReloadRunnerGames({ loadedVersion: null, currentVersion: 0, games: null })).toBe(
      true,
    )
    expect(shouldReloadRunnerGames({ loadedVersion: null, currentVersion: 0, games })).toBe(true)
    expect(shouldReloadRunnerGames({ loadedVersion: 0, currentVersion: 0, games: null })).toBe(true)
  })

  it('skips reload when version matches and no missing priority game is requested', () => {
    expect(shouldReloadRunnerGames({ loadedVersion: 3, currentVersion: 3, games })).toBe(false)
    expect(
      shouldReloadRunnerGames({ loadedVersion: 3, currentVersion: 3, games, priorityId: 'g2' }),
    ).toBe(false)
  })

  it('requires reload when gamesVersion has changed', () => {
    expect(shouldReloadRunnerGames({ loadedVersion: 3, currentVersion: 4, games })).toBe(true)
  })

  it('requires reload when priorityId is missing from the cached games list', () => {
    expect(
      shouldReloadRunnerGames({
        loadedVersion: 3,
        currentVersion: 3,
        games,
        priorityId: 'chesscom-999',
      }),
    ).toBe(true)
  })
})

describe('createProgressThrottle', () => {
  it('emits the first position immediately, throttles bursts to 250ms, and always emits the last', () => {
    const clock = createFakeClock()
    const emit = vi.fn<(done: number, total: number) => void>()
    const throttle = createProgressThrottle(emit, PROGRESS_THROTTLE_MS, clock)

    // First position is emitted immediately
    throttle.report(1, 20)
    expect(emit).toHaveBeenCalledTimes(1)
    expect(emit).toHaveBeenLastCalledWith(1, 20)

    // Rapid intermediate updates within 250ms coalesce into one trailing emission
    clock.advance(40)
    throttle.report(2, 20)
    clock.advance(40)
    throttle.report(3, 20)
    clock.advance(40)
    throttle.report(4, 20)
    clock.advance(40)
    throttle.report(5, 20)
    expect(emit).toHaveBeenCalledTimes(1)

    // Reaching 250ms from the first emission fires once with the latest value (5)
    clock.advance(90)
    expect(emit).toHaveBeenCalledTimes(2)
    expect(emit).toHaveBeenLastCalledWith(5, 20)
    expect(clock.activeTimers()).toBe(0)

    // More updates, then final position arrives before the next 250ms window expires
    clock.advance(50)
    throttle.report(12, 20)
    clock.advance(50)
    throttle.report(20, 20)
    expect(emit).toHaveBeenCalledTimes(3)
    expect(emit).toHaveBeenLastCalledWith(20, 20)
    expect(clock.activeTimers()).toBe(0)

    // Advancing further does not fire a duplicate
    clock.advance(500)
    expect(emit).toHaveBeenCalledTimes(3)
  })

  it('emits once for a single-position game', () => {
    const clock = createFakeClock()
    const emit = vi.fn<(done: number, total: number) => void>()
    const throttle = createProgressThrottle(emit, PROGRESS_THROTTLE_MS, clock)

    throttle.report(1, 1)
    expect(emit).toHaveBeenCalledTimes(1)
    expect(emit).toHaveBeenLastCalledWith(1, 1)
    expect(clock.activeTimers()).toBe(0)
  })

  it('cancels pending trailing updates when cancelled mid-game', () => {
    const clock = createFakeClock()
    const emit = vi.fn<(done: number, total: number) => void>()
    const throttle = createProgressThrottle(emit, PROGRESS_THROTTLE_MS, clock)

    throttle.report(1, 30)
    clock.advance(50)
    throttle.report(4, 30)
    expect(clock.activeTimers()).toBe(1)

    throttle.cancel()
    expect(clock.activeTimers()).toBe(0)
    clock.advance(500)
    expect(emit).toHaveBeenCalledTimes(1)
  })
})
