import { applyGameFilter, type GameFilter } from '../games/filter'
import type { Color, Game } from '../games/model'
import { bareSan, isStandardStart, openingSans } from '../games/sanTokens'
import { isSparringGameId } from '../rivals/saveSparring'
import { Chess } from 'chess.js'
import { positionKey } from './expand'
import type { LessonIndexEntry, LessonRole } from './types'

/** One of the user's games that reached the trap. */
export interface LessonGame {
  game: Game
  /** `attack`: the user had set the trap; `refute`: it was set against them. */
  role: LessonRole
  /** The defender took the bait. */
  fell: boolean
  /** Half-moves before the defender's telling move (their last one the lesson knows). */
  decisionPly: number
  /** What the defender played there. */
  playedSan: string | null
}

export interface RoleCounts {
  /** Games where the trap was on the board. */
  entered: number
  /** …where the defender took the bait. */
  fell: number
  /** …that the user lost, for whatever reason. */
  lost: number
}

export interface LessonMatches {
  /** Newest first. */
  games: LessonGame[]
  counts: Record<LessonRole, RoleCounts>
}

interface LessonKey {
  prefix: string
  /** Each side's moves up to the entry position, sorted: equal for any move order. */
  bag: string
  /** Any other move before the entry position rules a game out at once. */
  known: ReadonlySet<string>
  positionKey: string
  entryPly: number
  /** The setup's remaining moves, from the entry to the key position. */
  rest: string[]
  baits: ReadonlySet<string>
}

const bagOf = (sans: readonly string[], plies: number): string => {
  const sides: [string[], string[]] = [[], []]
  for (let i = 0; i < plies; i++) sides[i % 2]!.push(sans[i]!)
  return sides.map((side) => side.sort().join(' ')).join('|')
}

function keyOf(lesson: LessonIndexEntry): LessonKey {
  const setup = lesson.setupSans.map(bareSan)
  return {
    prefix: setup.slice(0, lesson.entryPly).join(' '),
    bag: bagOf(setup, lesson.entryPly),
    known: new Set(setup.slice(0, lesson.entryPly)),
    positionKey: positionKey(lesson.entryFen),
    entryPly: lesson.entryPly,
    rest: setup.slice(lesson.entryPly),
    baits: new Set(lesson.baitSans.map(bareSan)),
  }
}

/** Whether the first moves lead to exactly the lesson's position (same castling rights too). */
function reaches(sans: readonly string[], key: LessonKey): boolean {
  if (sans.length < key.entryPly) return false
  for (let i = 0; i < key.entryPly; i++) if (!key.known.has(sans[i]!)) return false
  if (sans.slice(0, key.entryPly).join(' ') === key.prefix) return true
  if (bagOf(sans, key.entryPly) !== key.bag) return false
  // Same moves in another order: nearly always the same position, so only now ask chess.js.
  try {
    const chess = new Chess()
    for (const san of sans.slice(0, key.entryPly)) chess.move(san)
    return positionKey(chess.fen()) === key.positionKey
  } catch {
    return false
  }
}

function matchGame(game: Game, trapSide: Color, key: LessonKey): LessonGame | null {
  const sans = openingSans(game)
  if (!reaches(sans, key) || !isStandardStart(game.pgn)) return null
  let followed = 0
  while (followed < key.rest.length && sans[key.entryPly + followed] === key.rest[followed]) {
    followed++
  }
  const atKey = followed === key.rest.length
  // The trap side left the line first: the defender's last lesson move is the one before.
  const decisionPly = key.entryPly + (atKey ? followed : followed - (followed % 2))
  const played = sans[decisionPly]
  return {
    game,
    role: game.userColor === trapSide ? 'attack' : 'refute',
    fell: atKey && played !== undefined && key.baits.has(played),
    decisionPly,
    playedSan: played ?? null,
  }
}

const emptyCounts = (): RoleCounts => ({ entered: 0, fell: 0, lost: 0 })

/** Finds the lesson's trap in the user's own games by comparing written moves. */
export function matchLesson(lesson: LessonIndexEntry, games: readonly Game[]): LessonMatches {
  const key = keyOf(lesson)
  const counts: Record<LessonRole, RoleCounts> = { attack: emptyCounts(), refute: emptyCounts() }
  const found: LessonGame[] = []
  for (const game of games) {
    // Games against the app's own bots are practice, not history.
    if (isSparringGameId(game.id)) continue
    const match = matchGame(game, lesson.trapSide, key)
    if (!match) continue
    found.push(match)
    const count = counts[match.role]
    count.entered++
    if (match.fell) count.fell++
    if (game.outcome === 'loss') count.lost++
  }
  found.sort((a, b) => b.game.endTime - a.game.endTime)
  return { games: found, counts }
}

export interface RangedMatches extends LessonMatches {
  /** True when the chosen date range had nothing and older games were used. */
  widened: boolean
}

/** Matches in the shared filter; when it has none, in all games of those tempos. Null: never met. */
export function matchLessonInRange(
  lesson: LessonIndexEntry,
  games: readonly Game[],
  filter: GameFilter,
  now: number,
): RangedMatches | null {
  const inRange = matchLesson(lesson, applyGameFilter(games, filter, now))
  if (inRange.games.length > 0) return { ...inRange, widened: false }
  if (filter.dateRange === 'all') return null
  const older = matchLesson(lesson, applyGameFilter(games, { ...filter, dateRange: 'all' }, now))
  return older.games.length > 0 ? { ...older, widened: true } : null
}
