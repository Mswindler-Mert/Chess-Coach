import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readBackup, type Backup } from '../core/backup/backup'
import { exportBackup, importBackup } from './backup'

// Just enough of the database for a backup: `settings` holds the progress, the other tables are empty.
const { settings } = vi.hoisted(() => ({ settings: new Map<string, unknown>() }))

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
  endgameStats: { u: { rating: 1040, solved: 7, attempts: 12, streak: 0, best: 4 } },
  openingKnown: { 'italian:main': true },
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
  beforeEach(() => settings.clear())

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
      // More attempts but fewer solved: the newer rating is taken, the level must not drop.
      endgameStats: { u: { rating: 980, solved: 5, attempts: 15, streak: 1, best: 2 } },
      openingKnown: { 'london:main': true },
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
      endgameStats: { u: { rating: 980, solved: 7, attempts: 15, streak: 1, best: 4 } },
      openingKnown: { 'italian:main': true, 'london:main': true },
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
