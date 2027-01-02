import { describe, expect, it } from 'vitest'
import {
  type ActivityLog,
  addActivity,
  addCategoryActivity,
  buildDailyPlan,
  type DailyBreakdownLog,
  dayKey,
  LOG_DAYS,
  needsWarmup,
  REST_EVERY,
  streakOf,
  todayCategoryProgress,
} from './daily'

// Local dates at noon, so the tests do not depend on the machine's time zone.
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12)
const TODAY = day(2026, 11, 22)

describe('dayKey', () => {
  it('formats the local calendar day', () => {
    expect(dayKey(TODAY)).toBe('2026-11-22')
    expect(dayKey(day(2026, 1, 5))).toBe('2026-01-05')
    expect(dayKey(new Date(2026, 10, 22, 0, 0, 1))).toBe('2026-11-22')
    expect(dayKey(new Date(2026, 10, 22, 23, 59, 59))).toBe('2026-11-22')
  })
})

describe('addActivity', () => {
  it('counts exercises per day', () => {
    let log: ActivityLog = {}
    log = addActivity(log, TODAY)
    log = addActivity(log, TODAY, 2)
    expect(log).toEqual({ '2026-11-22': 3 })
  })

  it('drops days older than the log window', () => {
    const old = dayKey(new Date(2026, 10, 22 - LOG_DAYS - 1, 12))
    const log = addActivity({ [old]: 5, '2026-11-01': 2 }, TODAY)
    expect(log).toEqual({ '2026-11-01': 2, '2026-11-22': 1 })
  })
})

describe('streakOf', () => {
  it('counts consecutive days up to today', () => {
    const log = { '2026-11-20': 1, '2026-11-21': 4, '2026-11-22': 2 }
    expect(streakOf(log, TODAY)).toEqual({ current: 3, best: 3, today: 2, rested: false })
  })

  it('keeps yesterday’s streak alive while today is still open', () => {
    const log = { '2026-11-20': 1, '2026-11-21': 4 }
    expect(streakOf(log, TODAY)).toEqual({ current: 2, best: 2, today: 0, rested: false })
  })

  it('breaks after a missed day and remembers the best run', () => {
    const log = {
      '2026-10-30': 1,
      '2026-10-31': 1,
      '2026-11-01': 1,
      '2026-11-02': 1,
      '2026-11-21': 0,
      '2026-11-22': 1,
    }
    expect(streakOf(log, TODAY)).toEqual({ current: 1, best: 4, today: 1, rested: false })
  })

  it('crosses month ends', () => {
    const log = { '2026-11-30': 1, '2026-12-01': 1 }
    expect(streakOf(log, day(2026, 12, 1)).current).toBe(2)
  })

  it('is zero without activity', () => {
    expect(streakOf({}, TODAY)).toEqual({ current: 0, best: 0, today: 0, rested: false })
  })

  const logOf = (...days: number[]): ActivityLog =>
    Object.fromEntries(days.map((d) => [dayKey(day(2026, 11, d)), 1]))

  it('forgives one missed day without counting it', () => {
    expect(streakOf(logOf(19, 20, 22), TODAY)).toMatchObject({ current: 3, best: 3, rested: true })
    // Yesterday was missed and today is still open.
    expect(streakOf(logOf(19, 20), TODAY)).toMatchObject({ current: 2, rested: true })
    // The rest day was earlier: nothing to tell today.
    expect(streakOf(logOf(18, 20, 21, 22), TODAY)).toMatchObject({ current: 4, rested: false })
  })

  it('breaks after two missed days in a row', () => {
    expect(streakOf(logOf(18, 19), TODAY)).toMatchObject({ current: 0, best: 2, rested: false })
    expect(streakOf(logOf(18, 19, 22), TODAY)).toMatchObject({ current: 1, rested: false })
  })

  it('gives the next rest day only a week after the last one', () => {
    expect(streakOf(logOf(15, 17, 18, 19, 20, 22), TODAY)).toMatchObject({
      current: 5,
      best: 5,
      rested: true,
    })
    expect(streakOf(logOf(13, 15, 16, 17, 18, 19, 20, 22), TODAY)).toMatchObject({
      current: 8,
      rested: true,
    })
  })

  it('drops an older rest day instead of resetting a newer valid streak', () => {
    const janLog: ActivityLog = {
      '2026-01-01': 1,
      '2026-01-03': 1,
      '2026-01-04': 1,
      '2026-01-05': 1,
      '2026-01-06': 1,
      '2026-01-07': 1,
    }
    expect(streakOf(janLog, day(2026, 1, 9))).toEqual({
      current: 5,
      best: 6,
      today: 0,
      rested: true,
    })
    expect(streakOf({ ...janLog, '2026-01-09': 1 }, day(2026, 1, 9))).toEqual({
      current: 6,
      best: 6,
      today: 1,
      rested: true,
    })
  })

  it('matches the longest valid streak definition on every 12-day pattern', () => {
    const totalDays = 12
    const keys = Array.from({ length: totalDays }, (_, i) => dayKey(day(2026, 1, i + 1)))
    const today = day(2026, 1, totalDays)

    const validSpan = (mask: number, start: number, end: number): boolean => {
      let prevRest = -Infinity
      for (let d = start; d <= end; d++) {
        if ((mask & (1 << d)) !== 0) continue
        if (d - prevRest < REST_EVERY) return false
        prevRest = d
      }
      return true
    }

    const countActive = (mask: number, start: number, end: number): number => {
      let count = 0
      for (let d = start; d <= end; d++) {
        if ((mask & (1 << d)) !== 0) count++
      }
      return count
    }

    for (let mask = 0; mask < 1 << totalDays; mask++) {
      const log: ActivityLog = {}
      for (let d = 0; d < totalDays; d++) {
        if ((mask & (1 << d)) !== 0) log[keys[d]!] = 1
      }

      let best = 0
      for (let start = 0; start < totalDays; start++) {
        if ((mask & (1 << start)) === 0) continue
        for (let end = start; end < totalDays; end++) {
          if ((mask & (1 << end)) === 0) continue
          if (validSpan(mask, start, end)) {
            best = Math.max(best, countActive(mask, start, end))
          }
        }
      }

      const todayIdx = totalDays - 1
      const endIdx = (mask & (1 << todayIdx)) !== 0 ? todayIdx : todayIdx - 1
      let current = 0
      let rested = false
      for (let start = 0; start <= endIdx; start++) {
        if ((mask & (1 << start)) === 0) continue
        if (validSpan(mask, start, endIdx)) {
          current = countActive(mask, start, endIdx)
          rested = (mask & (1 << (todayIdx - 1))) === 0 && start < todayIdx - 1
          break
        }
      }

      expect(streakOf(log, today)).toEqual({
        current,
        best,
        today: (mask & (1 << todayIdx)) !== 0 ? 1 : 0,
        rested,
      })
    }
  })
})

describe('buildDailyPlan', () => {
  it('lists puzzles, drills, a lesson and the last game', () => {
    const plan = buildDailyPlan({
      puzzles: { due: 2, fresh: 10 },
      drills: { due: 0, fresh: 1 },
      nextLesson: 'rook-mate',
      lastGame: { gameId: 'g1', ply: 21 },
    })
    expect(plan).toEqual([
      { kind: 'puzzles', count: 5, due: 2 },
      { kind: 'hanging', count: 1, due: 0 },
      { kind: 'endgame', lessonId: 'rook-mate' },
      { kind: 'review', gameId: 'g1', ply: 21 },
    ])
  })

  it('leaves out kinds with nothing to do', () => {
    const plan = buildDailyPlan({
      puzzles: { due: 0, fresh: 0 },
      drills: { due: 0, fresh: 0 },
      nextLesson: null,
      lastGame: null,
    })
    expect(plan).toEqual([])
  })

  it('adds up to 3 mate patterns after the hanging-piece drills', () => {
    const plan = buildDailyPlan({
      puzzles: { due: 0, fresh: 0 },
      drills: { due: 0, fresh: 2 },
      mates: { due: 1, fresh: 39 },
      nextLesson: null,
      lastGame: null,
    })
    expect(plan).toEqual([
      { kind: 'hanging', count: 2, due: 0 },
      { kind: 'mates', count: 3, due: 1 },
    ])
  })
})

describe('todayCategoryProgress', () => {
  it('tracks puzzles, openings, and sparring goals independently', () => {
    let log: DailyBreakdownLog = {}
    log = addCategoryActivity(log, TODAY, 'puzzles', 3)
    log = addCategoryActivity(log, TODAY, 'openings', 1)
    const partial = todayCategoryProgress(log, TODAY)
    expect(partial.counts).toEqual({ puzzles: 3, openings: 1, sparring: 0 })
    expect(partial.allDone).toBe(false)
    // 3 + 1 + 0 = 4 out of 7 goal units
    expect(partial.share).toBeCloseTo(4 / 7, 3)

    log = addCategoryActivity(log, TODAY, 'puzzles', 4)
    log = addCategoryActivity(log, TODAY, 'sparring', 1)
    const done = todayCategoryProgress(log, TODAY)
    expect(done.allDone).toBe(true)
    expect(done.share).toBe(1)
  })
})

describe('needsWarmup', () => {
  const mates = { kind: 'mates', count: 3, due: 0 } as const
  const puzzles = { kind: 'puzzles', count: 1, due: 0 } as const

  it('fills the wait until the first own puzzle is ready', () => {
    expect(needsWarmup([mates], true)).toBe(true)
    expect(needsWarmup([puzzles, mates], true)).toBe(false)
  })

  it('stays quiet when nothing is being prepared', () => {
    expect(needsWarmup([mates], false)).toBe(false)
  })
})
