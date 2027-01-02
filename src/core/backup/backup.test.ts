import { describe, expect, it } from 'vitest'
import { newProgress, withFinish } from '../kids/progress'
import { openLog } from '../kids/visits'
import type { PuzzleProgress } from '../training/leitner'
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  mergeActivityLog,
  mergeDailyBreakdown,
  mergeDone,
  mergeEndgameProgress,
  mergePackStats,
  mergeReflexBest,
  mergeVisionBest,
  newerRecords,
  readBackup,
  type Backup,
} from './backup'

const analysis = {
  gameId: 'g1',
  username: 'u',
  analyzedAt: 10,
  engine: 'stockfish-19-lite',
  depth: 12,
  version: 1,
  positions: [
    { score: { type: 'cp', value: 0 }, bestMove: 'e2e4', pv: ['e2e4'], depth: 12 },
    { score: { type: 'cp', value: 0 }, bestMove: null, pv: [], depth: 12 },
  ],
  moves: [
    {
      ply: 1,
      color: 'white',
      uci: 'e2e4',
      san: 'e4',
      winBefore: 50,
      winAfter: 50,
      loss: 0,
      moveClass: 'best',
      phase: 'opening',
    },
  ],
  summary: {
    white: { inaccuracy: 0, mistake: 0, blunder: 0 },
    black: { inaccuracy: 0, mistake: 0, blunder: 0 },
  },
} satisfies Backup['analyses'][number]

const progress = (puzzleId: string, lastAttemptAt: number): PuzzleProgress => ({
  puzzleId,
  username: 'u',
  box: 2,
  dueAt: lastAttemptAt + 1,
  attempts: 2,
  correct: 1,
  lastAttemptAt,
  lastCorrect: true,
})

const backup: Backup = {
  format: BACKUP_FORMAT,
  version: BACKUP_VERSION,
  exportedAt: 100,
  usernames: ['u'],
  analyses: [analysis],
  puzzleProgress: [progress('g1:5', 50)],
  endgameProgress: { lucena: { attempts: 3, solved: true, bestMoves: 12 } },
  activityLog: { '2026-11-22': 4 },
  openingProgress: { 'italian:main': true },
  tacticProgress: { 'fork-escape:one': true },
  lessonProgress: { 'club-legal-mate:attack:attack-1': true },
  visionBest: { color: 21 },
  reflexBest: { u: { bestScore: 90, bestStreak: 7 } },
  dailyBreakdown: { '2026-11-22': { puzzles: 3, openings: 1, sparring: 0 } },
  packStats: { u: { rating: 1120, solved: 8, attempts: 10, streak: 3, best: 5 } },
  kidProgress: [withFinish(newProgress('knight'), true, '2027-01-02')],
  kidVisits: [openLog('knight', 'learn', false, 5).visit],
  endgameStats: { u: { rating: 1040, solved: 2, attempts: 3, streak: 1, best: 2 } },
  openingKnown: { 'italian:main': true },
}

/** The file as version 1 wrote it. */
const versionOne = {
  format: 'chess-coach-backup',
  version: 1,
  exportedAt: 1700000000000,
  usernames: ['u'],
  analyses: [analysis],
  puzzleProgress: [progress('g1:5', 50)],
  endgameProgress: { lucena: { attempts: 3, solved: true, bestMoves: 12 } },
  activityLog: { '2026-11-22': 4 },
}

describe('readBackup', () => {
  it('accepts a valid backup', () => {
    const result = readBackup(JSON.stringify(backup))
    expect(result).toEqual({ ok: true, backup })
  })

  it('reads version 1 files, which have no lesson progress or records', () => {
    expect(readBackup(JSON.stringify(versionOne))).toEqual({
      ok: true,
      backup: {
        ...versionOne,
        version: BACKUP_VERSION,
        openingProgress: {},
        tacticProgress: {},
        lessonProgress: {},
        visionBest: {},
        reflexBest: {},
        dailyBreakdown: {},
        packStats: {},
        kidProgress: [],
        kidVisits: [],
        endgameStats: {},
        openingKnown: {},
      },
    })
  })

  it('reads version 2 files, which have no kids mode', () => {
    const { kidProgress: _none, kidVisits: _nor, ...versionTwo } = { ...backup, version: 2 }
    expect(readBackup(JSON.stringify(versionTwo))).toEqual({
      ok: true,
      backup: { ...backup, kidProgress: [], kidVisits: [] },
    })
  })

  it.each(['packStats', 'endgameStats', 'openingKnown'] as const)(
    'reads files that have no %s yet',
    (field) => {
      const { [field]: _omitted, ...older } = backup
      expect(readBackup(JSON.stringify(older))).toEqual({
        ok: true,
        backup: { ...backup, [field]: {} },
      })
    },
  )

  it('reads version 3 files, which have stops but no visits', () => {
    const { kidVisits: _none, ...versionThree } = { ...backup, version: 3 }
    expect(readBackup(JSON.stringify(versionThree))).toEqual({
      ok: true,
      backup: { ...backup, kidVisits: [] },
    })
  })

  it('combines a stop that is listed twice', () => {
    const twice = [
      withFinish(newProgress('knight'), false, '2027-01-01'),
      withFinish(newProgress('knight'), true, '2027-01-02'),
    ]
    const result = readBackup(JSON.stringify({ ...backup, kidProgress: twice }))
    if (!result.ok) throw new Error(result.error)
    expect(result.backup.kidProgress).toEqual([{ ...twice[0], secondStar: true }])
  })

  it.each([
    ['openingProgress', { 'italian:main': 'yes' }],
    ['tacticProgress', ['fork-escape:one']],
    ['lessonProgress', { 'club-legal-mate:attack:attack-1': 1 }],
    ['visionBest', { color: '21' }],
    ['visionBest', { color: -1 }],
    ['reflexBest', { u: { bestScore: 90 } }],
    ['reflexBest', { u: 90 }],
    ['dailyBreakdown', { '2026-11-22': 4 }],
    ['dailyBreakdown', { '2026-11-22': { puzzles: 'many' } }],
    ['dailyBreakdown', undefined],
    ['kidProgress', undefined],
    ['kidProgress', { knight: true }],
    ['kidProgress', [{ stopId: 'knight' }]],
    ['kidVisits', undefined],
    ['kidVisits', [{ id: 'knight:5' }]],
    ['packStats', null],
    ['packStats', { u: { rating: 200, solved: 0, attempts: 0, streak: 0, best: 0 } }],
    ['packStats', { u: { rating: 1000, solved: 5, attempts: 2, streak: 0, best: 0 } }],
    ['packStats', { u: { rating: 1000, solved: 2, attempts: 2, streak: 3, best: 1 } }],
    ['endgameStats', null],
    ['endgameStats', { u: { rating: 1000, solved: 5, attempts: 2, streak: 0, best: 0 } }],
    ['openingKnown', { 'italian:main': 1 }],
  ])('rejects a damaged %s: %j', (field, value) => {
    expect(readBackup(JSON.stringify({ ...backup, [field]: value }))).toEqual({
      ok: false,
      error: 'shape',
    })
  })

  it('drops prototype-related keys and unknown vision modes from the new fields', () => {
    const unsafe = (value: unknown) =>
      `{"__proto__":${JSON.stringify(value)},"constructor":${JSON.stringify(value)},"ok":${JSON.stringify(value)}}`
    const values = {
      openingProgress: true,
      tacticProgress: true,
      lessonProgress: true,
      reflexBest: { bestScore: 1, bestStreak: 1 },
      dailyBreakdown: { puzzles: 1, openings: 0, sparring: 0 },
      packStats: { rating: 1000, solved: 1, attempts: 1, streak: 1, best: 1 },
    }
    const parts = Object.entries(values).map(([key, value]) => `"${key}":${unsafe(value)}`)
    parts.push('"visionBest":{"__proto__":5,"constructor":5,"later-mode":5,"find":5}')
    const text = `${JSON.stringify(backup).slice(0, -1)},${parts.join(',')}}`
    const result = readBackup(text)
    if (!result.ok) throw new Error(result.error)
    for (const key of Object.keys(values) as (keyof typeof values)[]) {
      expect(Object.keys(result.backup[key])).toEqual(['ok'])
    }
    expect(result.backup.visionBest).toEqual({ find: 5 })
    expect(({} as Record<string, unknown>).bestScore).toBeUndefined()
  })

  it('rejects files that are not backups', () => {
    expect(readBackup('not json')).toEqual({ ok: false, error: 'not-json' })
    expect(readBackup('{"format":"something-else"}')).toEqual({ ok: false, error: 'format' })
    expect(readBackup(JSON.stringify({ ...backup, version: 99 }))).toEqual({
      ok: false,
      error: 'version',
    })
  })

  it('rejects broken records', () => {
    const broken = { ...backup, analyses: [{ ...analysis, positions: [] }] }
    expect(readBackup(JSON.stringify(broken))).toEqual({ ok: false, error: 'shape' })
    const badLog = { ...backup, activityLog: { '2026-11-22': 'many' } }
    expect(readBackup(JSON.stringify(badLog))).toEqual({ ok: false, error: 'shape' })
  })

  it('rejects endgame progress with the wrong shape', () => {
    const bad = [
      { lucena: 'solved' },
      { lucena: { attempts: '3', solved: true, bestMoves: 12 } },
      { lucena: { attempts: 3, solved: 'yes', bestMoves: 12 } },
      { lucena: { attempts: 3, solved: true, bestMoves: -1 } },
      { lucena: { attempts: 1.5, solved: true, bestMoves: null } },
      { lucena: { attempts: 3, solved: true } },
    ]
    for (const endgameProgress of bad) {
      expect(readBackup(JSON.stringify({ ...backup, endgameProgress }))).toEqual({
        ok: false,
        error: 'shape',
      })
    }
  })

  it('drops prototype-related keys from progress and activity', () => {
    const text = JSON.stringify(backup)
      .replace(
        '"lucena":',
        '"__proto__":{"attempts":1,"solved":true,"bestMoves":null},"constructor":{"attempts":1,"solved":true,"bestMoves":null},"lucena":',
      )
      .replace('"2026-11-22":4', '"__proto__":7,"2026-11-22":4')
    const result = readBackup(text)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(Object.keys(result.backup.endgameProgress)).toEqual(['lucena'])
    expect(Object.keys(result.backup.activityLog)).toEqual(['2026-11-22'])
    expect(Object.getPrototypeOf(result.backup.endgameProgress)).toBeNull()
  })
})

describe('newerRecords', () => {
  it('keeps incoming records that are new or newer', () => {
    const existing = new Map([
      ['a', progress('a', 10)],
      ['b', progress('b', 30)],
    ])
    const incoming = [progress('a', 20), progress('b', 30), progress('c', 5)]
    const result = newerRecords(
      existing,
      incoming,
      (p) => p.puzzleId,
      (p) => p.lastAttemptAt,
    )
    expect(result.map((p) => p.puzzleId)).toEqual(['a', 'c'])
  })
})

describe('mergeEndgameProgress', () => {
  it('takes the best of both devices', () => {
    const merged = mergeEndgameProgress(
      {
        lucena: { attempts: 3, solved: false, bestMoves: null },
        philidor: { attempts: 1, solved: true, bestMoves: 20 },
      },
      {
        lucena: { attempts: 1, solved: true, bestMoves: 15 },
        'rook-mate': { attempts: 2, solved: false, bestMoves: null },
      },
    )
    expect(merged).toEqual({
      lucena: { attempts: 3, solved: true, bestMoves: 15 },
      philidor: { attempts: 1, solved: true, bestMoves: 20 },
      'rook-mate': { attempts: 2, solved: false, bestMoves: null },
    })
  })

  it('never copies prototype-related keys', () => {
    const incoming = JSON.parse(
      '{"__proto__":{"attempts":9,"solved":true,"bestMoves":1},"lucena":{"attempts":1,"solved":false,"bestMoves":null}}',
    ) as Record<string, { attempts: number; solved: boolean; bestMoves: number | null }>
    const merged = mergeEndgameProgress({}, incoming)
    expect(Object.keys(merged)).toEqual(['lucena'])
    expect(Object.getPrototypeOf(merged)).toBeNull()
    expect(({} as Record<string, unknown>).attempts).toBeUndefined()
  })
})

describe('merging lesson progress and records', () => {
  it('counts a line as finished when either device finished it', () => {
    expect(mergeDone({ a: true, b: false }, { a: false, b: true, c: true })).toEqual({
      a: true,
      b: true,
      c: true,
    })
  })

  it('keeps the better record of each kind', () => {
    expect(mergeVisionBest({ color: 21, find: 3 }, { color: 10, moves: 8 })).toEqual({
      color: 21,
      find: 3,
      moves: 8,
    })
    expect(
      mergeReflexBest(
        { u: { bestScore: 90, bestStreak: 2 } },
        { u: { bestScore: 40, bestStreak: 7 }, v: { bestScore: 5, bestStreak: 1 } },
      ),
    ).toEqual({ u: { bestScore: 90, bestStreak: 7 }, v: { bestScore: 5, bestStreak: 1 } })
  })

  it('keeps the larger count per day and category', () => {
    expect(
      mergeDailyBreakdown(
        { '2026-11-22': { puzzles: 3, openings: 0, sparring: 1 } },
        { '2026-11-22': { puzzles: 1, openings: 1 }, '2026-11-21': { sparring: 2 } },
      ),
    ).toEqual({
      '2026-11-21': { puzzles: 0, openings: 0, sparring: 2 },
      '2026-11-22': { puzzles: 3, openings: 1, sparring: 1 },
    })
  })

  it('keeps the pack stats with more attempts per user', () => {
    const a = { rating: 1080, solved: 4, attempts: 6, streak: 1, best: 3 }
    const b = { rating: 1150, solved: 9, attempts: 12, streak: 2, best: 4 }
    const c = { rating: 960, solved: 1, attempts: 2, streak: 0, best: 1 }
    expect(mergePackStats({ u: a, v: c }, { u: b })).toEqual({ u: b, v: c })
    expect(mergePackStats({ u: b }, { u: a })).toEqual({ u: b })
    // A tie keeps the receiving device's rating, but never fewer solved puzzles.
    const tie = { rating: 1200, solved: 5, attempts: 6, streak: 2, best: 2 }
    expect(mergePackStats({ u: a }, { u: tie })).toEqual({ u: { ...a, solved: 5 } })
  })
})

describe('mergeActivityLog', () => {
  it('keeps the larger count per day', () => {
    expect(
      mergeActivityLog({ '2026-11-21': 3, '2026-11-22': 1 }, { '2026-11-22': 5, '2026-11-20': 2 }),
    ).toEqual({
      '2026-11-20': 2,
      '2026-11-21': 3,
      '2026-11-22': 5,
    })
  })

  it('never copies prototype-related keys', () => {
    const incoming = JSON.parse('{"__proto__":3,"constructor":2,"2026-11-22":1}') as Record<
      string,
      number
    >
    expect(Object.keys(mergeActivityLog({}, incoming))).toEqual(['2026-11-22'])
  })
})
