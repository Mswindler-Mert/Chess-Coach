import { describe, expect, it } from 'vitest'
import { fixtureGames, OWNER } from '../../../tests/helpers'
import { readLessonFiles } from '../../../scripts/lib/lessonFiles'
import { normalizeGame, type Color, type Game, type Outcome } from '../games/model'
import { indexEntryOf } from './expand'
import { matchLesson, matchLessonInRange } from './match'
import { readLesson } from './schema'
import type { LessonIndexEntry } from './types'

const entries = new Map<string, LessonIndexEntry>()
for (const { json } of await readLessonFiles()) {
  const read = readLesson(json)
  if (read.ok) entries.set(read.value.id, indexEntryOf(read.value))
}
const shilling = entries.get('club-blackburne-shilling')!
const caro = entries.get('club-caro-smothered')!

const NOW = Date.parse('2026-12-24T00:00:00Z')
const DAY = 24 * 60 * 60 * 1000
let nextId = 0
const game = (
  moves: string,
  userColor: Color,
  outcome: Outcome = 'win',
  over: Partial<Game> = {},
): Game => ({
  id: `g${nextId++}`,
  username: 'u',
  url: '',
  timeClass: 'blitz',
  timeControl: '180',
  rated: true,
  endTime: NOW - DAY,
  userColor,
  outcome,
  resultCode: 'x',
  endReason: 'x',
  white: { username: 'w', rating: 300 },
  black: { username: 'b', rating: 300 },
  opening: null,
  plies: null,
  pgn: `[Event "x"]\n\n${moves}`,
  ...over,
})

const TRAP = 'e4 e5 Nf3 Nc6 Bc4 Nd4'

describe('matchLesson', () => {
  it('counts entering, falling and losing separately, per role', () => {
    const { counts, games } = matchLesson(shilling, [
      game(`${TRAP} Nxe5 Qg5 Nxf7 Qxg2`, 'white', 'loss'), // fell and lost
      game(`${TRAP} Nxe5 Qg5 Nxf7 Qxg2`, 'white', 'win'), // fell but won
      game(`${TRAP} Nxd4 exd4`, 'white', 'loss'), // answered well, lost anyway
      game(`${TRAP} Nxe5 Qg5 Nxf7 Qxg2`, 'black', 'win'), // the user's own trap
      game('e4 e5 Nf3 Nc6 Bc4 Bc5', 'white', 'loss'), // never met it
    ])
    expect(counts.refute).toEqual({ entered: 3, fell: 2, lost: 2 })
    expect(counts.attack).toEqual({ entered: 1, fell: 1, lost: 0 })
    expect(games).toHaveLength(4)
  })

  it('points at the defender’s last lesson move', () => {
    const at = (moves: string) => {
      const [match] = matchLesson(shilling, [game(moves, 'white')]).games
      return [match!.decisionPly, match!.playedSan, match!.fell]
    }
    expect(at(`${TRAP} Nxd4 exd4`)).toEqual([6, 'Nxd4', false])
    expect(at(`${TRAP} Nxe5 Qe7`)).toEqual([6, 'Nxe5', false])
    expect(at(`${TRAP} Nxe5 Qg5 Bxf7+ Kd8`)).toEqual([8, 'Bxf7', false])
    expect(at(`${TRAP} Nxe5 Qg5 Nxf7`)).toEqual([8, 'Nxf7', true])
    expect(at(TRAP)).toEqual([6, null, false])
  })

  it('finds the position by another move order, but not a similar one', () => {
    const transposed = game('Nf3 Nc6 e4 e5 Bc4 Nd4 Nxd4', 'white')
    expect(matchLesson(shilling, [transposed]).games).toHaveLength(1)
    // Same moves for Caro-Kann through another order.
    const other = game('d4 c6 e4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6 Nd6#', 'black', 'loss')
    expect(matchLesson(caro, [other]).counts.refute).toEqual({ entered: 1, fell: 1, lost: 1 })
    const different = game('e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nf6 Qe2', 'black')
    expect(matchLesson(caro, [different]).games).toHaveLength(0)
  })

  it('ignores practice games and games from a custom position', () => {
    const moves = `${TRAP} Nxe5 Qg5 Nxf7`
    const custom = game(moves, 'white')
    custom.pgn = `[SetUp "1"]\n[FEN "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"]\n\n${moves}`
    const bot = game(moves, 'white', 'win', { id: 'sparring-1' })
    expect(matchLesson(shilling, [custom, bot]).games).toHaveLength(0)
  })

  it('handles thousands of real games quickly', () => {
    const real = fixtureGames.map((raw) => normalizeGame(raw, OWNER)).filter((g) => g !== null)
    // Fresh objects, so nothing comes from the per-game cache.
    const many = Array.from({ length: 208 }, (_, i) => ({ ...real[i % real.length]! }))
    const start = performance.now()
    for (const entry of entries.values()) matchLesson(entry, many)
    expect(performance.now() - start).toBeLessThan(200)
  })
})

describe('matchLessonInRange', () => {
  const filter = { timeClasses: ['blitz'] as const, dateRange: '30d' as const }
  const old = game(`${TRAP} Nxd4`, 'white', 'win', { endTime: NOW - 200 * DAY })

  it('uses the chosen range first, then all games of the same tempo, then nothing', () => {
    const recent = game(`${TRAP} Nxd4`, 'white')
    expect(matchLessonInRange(shilling, [recent, old], filter, NOW)).toMatchObject({
      widened: false,
      counts: { refute: { entered: 1 } },
    })
    expect(matchLessonInRange(shilling, [old], filter, NOW)).toMatchObject({ widened: true })
    const bullet = { ...old, timeClass: 'bullet' as const }
    expect(matchLessonInRange(shilling, [bullet], filter, NOW)).toBeNull()
  })
})
