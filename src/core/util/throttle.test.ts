import { describe, expect, it, vi } from 'vitest'
import { createTrailingThrottle } from './throttle'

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

describe('createTrailingThrottle', () => {
  it('fires once at the trailing edge of a burst and at most once per interval', () => {
    const clock = createFakeClock()
    const fn = vi.fn<() => void>()
    const throttle = createTrailingThrottle(fn, 30_000, clock)

    // Repeated triggers every 1s during a 65s batch
    for (let s = 0; s < 65; s++) {
      throttle.trigger()
      clock.advance(1_000)
    }
    // Triggers at t=0 -> fires at t=30s; trigger at t=30s -> fires at t=60s; trigger at t=60s..64s still pending.
    expect(fn).toHaveBeenCalledTimes(2)
    expect(clock.activeTimers()).toBe(1)

    clock.advance(30_000)
    expect(fn).toHaveBeenCalledTimes(3)
    expect(clock.activeTimers()).toBe(0)
  })

  it('flush fires immediately if pending and clears the scheduled timer', () => {
    const clock = createFakeClock()
    const fn = vi.fn<() => void>()
    const throttle = createTrailingThrottle(fn, 30_000, clock)

    throttle.trigger()
    clock.advance(5_000)
    expect(fn).not.toHaveBeenCalled()

    throttle.flush()
    expect(fn).toHaveBeenCalledTimes(1)
    expect(clock.activeTimers()).toBe(0)

    // Advancing past original timer does not fire again.
    clock.advance(30_000)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('flush is a no-op when nothing is pending', () => {
    const clock = createFakeClock()
    const fn = vi.fn<() => void>()
    const throttle = createTrailingThrottle(fn, 30_000, clock)

    throttle.flush()
    expect(fn).not.toHaveBeenCalled()

    throttle.trigger()
    clock.advance(30_000)
    expect(fn).toHaveBeenCalledTimes(1)

    throttle.flush()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('cancel clears pending timer and prevents execution', () => {
    const clock = createFakeClock()
    const fn = vi.fn<() => void>()
    const throttle = createTrailingThrottle(fn, 30_000, clock)

    throttle.trigger()
    expect(clock.activeTimers()).toBe(1)

    throttle.cancel()
    expect(clock.activeTimers()).toBe(0)

    clock.advance(60_000)
    expect(fn).not.toHaveBeenCalled()

    // Flush after cancel does nothing either.
    throttle.flush()
    expect(fn).not.toHaveBeenCalled()
  })

  it('respects remaining cooldown after a flush before firing again', () => {
    const clock = createFakeClock()
    const fn = vi.fn<() => void>()
    const throttle = createTrailingThrottle(fn, 10_000, clock)

    throttle.trigger()
    clock.advance(2_000)
    throttle.flush() // fired at t=2_000
    expect(fn).toHaveBeenCalledTimes(1)

    clock.advance(3_000) // t=5_000 (3s since last fire, 7s remaining)
    throttle.trigger()
    clock.advance(6_999)
    expect(fn).toHaveBeenCalledTimes(1)
    clock.advance(1) // t=12_000 (10s since last fire)
    expect(fn).toHaveBeenCalledTimes(2)
  })
})
