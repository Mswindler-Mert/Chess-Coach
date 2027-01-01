import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readBackup, type Backup } from '../core/backup/backup'
import { newProgress, withFinish, type KidProgress } from '../core/kids/progress'
import { exportBackup, importBackup } from './backup'

// Just enough of the database for a backup: `settings` and `kidProgress` hold the progress, the other
// tables are empty.
const { settings, kids } = vi.hoisted(() => ({
  settings: new Map<string, unknown>(),
  kids: new Map<string, KidProgress>(),
}))

vi.mock('./schema', () => {
  const emptyTable = {
    toArray: async () => [],
    bulkGet: async () => [],
    bulkPut: async () => undefined,
  }
  const rows = () => [...settings].map(([key, value]) => ({ key, value }))
  const put = async (row: { key: string; value: unknown }) => {
    settings.set(row.key, structuredClone(row.value))
  }
  return {
    db: {
      analyses: emptyTable,
      puzzleProgress: emptyTable,
      kidProgress: {
        toArray: async () => [...kids.values()],
        bulkGet: async (ids: string[]) => ids.map((id) => kids.get(id)),
        bulkPut: async (list: KidProgress[]) => {
          for (const row of list) kids.set(row.stopId, structuredClone(row))
        },
      },
      settings: {
        get: async (key: string) => rows().find((row) => row.key === key),
        put,
        bulkPut: async (list: { key: string; value: unknown }[]) => {
          for (const row of list) await put(row)
        },
        where: () => ({
          startsWith: (prefix: string) => ({
            toArray: async () => rows().filter((row) => row.key.startsWith(prefix)),
          }),
        }),
      },
      transaction: async (...args: unknown[]) => (args.at(-1) as () => Promise<unknown>)(),
    },
  }
})

const fill = (values: Record<string, unknown>) => {
  settings.clear()
  for (const [key, value] of Object.entries(values)) settings.set(key, value)
}
const stored = () => Object.fromEntries(settings)

/** All progress kept in `settings`, as the app stores it. */
const progress = {
  endgameProgress: { lucena: { attempts: 3, solved: true, bestMoves: 12 } },
  activityLog: { '2026-12-24': 4 },
  openingProgress: { 'italian:main': true },
  tacticProgress: { 'fork-escape:one': true },
  lessonProgress: { 'club-legal-mate:attack:attack-1': true },
  dailyBreakdown: { '2026-12-24': { puzzles: 3, openings: 1, sparring: 0 } },
  packStats: { u: { rating: 1120, solved: 8, attempts: 10, streak: 3, best: 5 } },
  'visionBest:color': 21,
  'visionBest:moves': 8,
  'reflexBest:u': { bestScore: 90, bestStreak: 7 },
  'reflexBest:lichess:u': { bestScore: 40, bestStreak: 3 },
}

/** Export on one device, through a file, as the other device reads it. */
async function toFile(): Promise<Backup> {
  const checked = readBackup(JSON.stringify(await exportBackup(1)))
  if (!checked.ok) throw new Error(checked.error)
  return checked.backup
}

describe('backup round trip', () => {
  beforeEach(() => {
    settings.clear()
    kids.clear()
  })

  it('carries the kids mode along and never takes a star away', async () => {
    kids.set('knight', withFinish(newProgress('knight'), true, '2027-01-02'))
    kids.set('pawn', { ...newProgress('pawn'), startedOn: '2027-01-02', lostRounds: 1 })
    const backup = await toFile()
    const unfinished = { ...newProgress('pawn'), startedOn: '2027-01-01' }
    kids.clear()
    kids.set('pawn', unfinished)
    kids.set('rook-bishop', withFinish(newProgress('rook-bishop'), true, '2027-01-01'))
    await importBackup(backup)
    expect(kids.get('knight')).toMatchObject({ finishedOn: '2027-01-02', secondStar: true })
    expect(kids.get('pawn')).toEqual({ ...unfinished, lostRounds: 1 })
    expect(kids.get('rook-bishop')?.secondStar).toBe(true)
  })

  it('leaves the kids mode alone when the file has none', async () => {
    const backup = await toFile()
    kids.set('knight', withFinish(newProgress('knight'), true, '2027-01-02'))
    await importBackup(backup)
    expect(kids.get('knight')?.secondStar).toBe(true)
  })

  it('carries all progress to an empty device', async () => {
    fill(progress)
    const backup = await toFile()
    settings.clear()
    await importBackup(backup)
    expect(stored()).toEqual(progress)
  })

  it('leaves device preferences and the Syzygy cache out', async () => {
    fill({
      ...progress,
      timeClasses: ['blitz'],
      analysisDepth: 14,
      lastUsername: 'secret-name',
      syzygyCache: { someFen: 'cached' },
    })
    const text = JSON.stringify(await exportBackup(1))
    for (const word of ['timeClasses', 'analysisDepth', 'secret-name', 'someFen']) {
      expect(text).not.toContain(word)
    }
  })

  it('never moves the receiving device backwards', async () => {
    fill({
      openingProgress: { 'london:main': true },
      dailyBreakdown: { '2026-12-24': { puzzles: 1, openings: 0, sparring: 1 } },
      packStats: {
        u: { rating: 990, solved: 2, attempts: 4, streak: 0, best: 1 },
        v: { rating: 1300, solved: 15, attempts: 20, streak: 4, best: 6 },
      },
      'visionBest:color': 10,
      'visionBest:find': 30,
      'reflexBest:u': { bestScore: 100, bestStreak: 2 },
    })
    const backup = await toFile()
    fill(progress)
    await importBackup(backup)
    expect(stored()).toEqual({
      ...progress,
      openingProgress: { 'italian:main': true, 'london:main': true },
      dailyBreakdown: { '2026-12-24': { puzzles: 3, openings: 1, sparring: 1 } },
      packStats: {
        ...progress.packStats,
        v: { rating: 1300, solved: 15, attempts: 20, streak: 4, best: 6 },
      },
      'visionBest:find': 30,
      'reflexBest:u': { bestScore: 100, bestStreak: 7 },
    })
  })

  it('keeps packStats when importing an older version 2 file without it', async () => {
    fill(progress)
    const raw = (await exportBackup(1)) as unknown as Record<string, unknown>
    delete raw.packStats
    const checked = readBackup(JSON.stringify(raw))
    if (!checked.ok) throw new Error(checked.error)
    await importBackup(checked.backup)
    expect(stored()).toEqual(progress)
  })

  it('keeps the progress on this device when the file is from version 1', async () => {
    const old = readBackup(
      JSON.stringify({
        format: 'chess-coach-backup',
        version: 1,
        exportedAt: 1,
        usernames: [],
        analyses: [],
        puzzleProgress: [],
        endgameProgress: {},
        activityLog: { '2026-12-20': 2 },
      }),
    )
    if (!old.ok) throw new Error(old.error)
    fill(progress)
    await importBackup(old.backup)
    expect(stored()).toEqual({ ...progress, activityLog: { '2026-12-20': 2, '2026-12-24': 4 } })
  })
})
