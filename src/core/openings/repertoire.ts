import { describeMove, type MoveDetails } from '../analysis/explainMove'
import type { Color, Game, Outcome } from '../games/model'
import { bareSan, isStandardStart, openingSans } from '../games/sanTokens'
import {
  buildOpeningSteps,
  guideIdForOpeningFamily,
  OPENING_GUIDES,
  openingLineKey,
  type BilingualText,
  type OpeningGuide,
  type OpeningStep,
} from './guides'

export type Deviator = 'user' | 'opponent'

export interface GameRepertoireMatch {
  gameId: string
  userColor: Color
  outcome: Outcome
  endTime: number
  guideId: string
  guideName: BilingualText
  lineId: string
  lineTitle: BilingualText
  studyKey: string
  /** Number of consecutive initial half-moves that matched the book variation. */
  matchedPlies: number
  /** 1-based half-move where the game first deviated from book (`null` if never deviated). */
  deviationPly: number | null
  /** Who made the first off-book move (`null` if never deviated). */
  deviator: Deviator | null
  playedSan: string | null
  playedUci: string | null
  expectedSan: string | null
  expectedUci: string | null
  expectedNote: BilingualText | null
}

export interface RepertoireDeviationCluster {
  key: string
  guideId: string
  guideName: BilingualText
  lineId: string
  lineTitle: BilingualText
  /** `${guideId}:${lineId}` study identifier for OpeningTrainer. */
  studyKey: string
  userColor: Color
  deviationPly: number
  moveNumber: number
  deviator: Deviator
  playedSan: string
  playedUci: string
  expectedSan: string
  expectedUci: string
  expectedNote: BilingualText
  count: number
  wins: number
  draws: number
  losses: number
  /** Win ratio in `[0, 1]`: `wins / count`. */
  winRate: number
  /** Score ratio in `[0, 1]`: `(wins + 0.5 * draws) / count`. */
  scoreRate: number
  lastSeenAt: number
  gameIds: string[]
}

export interface RepertoireReport {
  totalGames: number
  matchedGames: number
  completedBookGames: number
  userDeviationCount: number
  opponentDeviationCount: number
  matches: GameRepertoireMatch[]
  /** Most frequent user deviations (count desc, lower winRate first, newest first). */
  topUserDeviations: RepertoireDeviationCluster[]
  /** Most frequent opponent deviations (count desc, newest first). */
  topOpponentDeviations: RepertoireDeviationCluster[]
}

export interface AnalyzeRepertoireOptions {
  guides?: readonly OpeningGuide[]
  /** Minimum initial half-moves that must match a line to count as entering that opening (default 2). */
  minMatchedPlies?: number
  /** Maximum clusters returned in `topUserDeviations` / `topOpponentDeviations` (default 8). */
  maxClusters?: number
}

interface ExpandedLine {
  guideId: string
  guideColor: Color
  guideName: BilingualText
  lineId: string
  lineTitle: BilingualText
  steps: OpeningStep[]
  /** The line's moves without check marks, as `openingSans` gives them. */
  sans: string[]
}

let defaultExpandedCache: ExpandedLine[] | null = null

function expandGuides(guides: readonly OpeningGuide[]): ExpandedLine[] {
  if (guides === OPENING_GUIDES && defaultExpandedCache) return defaultExpandedCache
  const expanded: ExpandedLine[] = []
  for (const guide of guides) {
    for (const line of guide.lines) {
      // Lines from a custom position can never match a game from move one.
      if (line.startFen) continue
      const steps = buildOpeningSteps(guide, line.id)
      if (steps.length === 0) continue
      expanded.push({
        guideId: guide.id,
        guideColor: guide.color,
        guideName: guide.name,
        lineId: line.id,
        lineTitle: line.title,
        steps,
        sans: steps.map((step) => bareSan(step.san)),
      })
    }
  }
  if (guides === OPENING_GUIDES) defaultExpandedCache = expanded
  return expanded
}

/**
 * Matches user games against `OPENING_GUIDES` variations for the user's colour, detects the exact
 * first off-book half-move (`deviationPly`) and who deviated (`'user'` vs `'opponent'`), and
 * aggregates the most frequent user & opponent deviations with win rates and guide/line links.
 * Compares written moves instead of replaying games: from the same position, the same SAN is the
 * same move.
 */
export function analyzeRepertoireDeviations(
  games: readonly Pick<Game, 'id' | 'userColor' | 'outcome' | 'endTime' | 'pgn' | 'opening'>[],
  options?: AnalyzeRepertoireOptions,
): RepertoireReport {
  const guides = options?.guides ?? OPENING_GUIDES
  const minMatchedPlies = Math.max(1, options?.minMatchedPlies ?? 2)
  const maxClusters = Math.max(1, options?.maxClusters ?? 8)
  const allLines = expandGuides(guides)

  const linesByColor: Record<Color, ExpandedLine[]> = {
    white: allLines.filter((l) => l.guideColor === 'white'),
    black: allLines.filter((l) => l.guideColor === 'black'),
  }

  const matches: GameRepertoireMatch[] = []
  let completedBookGames = 0
  let userDeviationCount = 0
  let opponentDeviationCount = 0

  type MutableCluster = {
    guideId: string
    guideName: BilingualText
    lineId: string
    lineTitle: BilingualText
    studyKey: string
    userColor: Color
    deviationPly: number
    moveNumber: number
    deviator: Deviator
    playedSan: string
    playedUci: string
    expectedSan: string
    expectedUci: string
    expectedNote: BilingualText
    count: number
    wins: number
    draws: number
    losses: number
    lastSeenAt: number
    gameIds: string[]
  }

  // The same few deviations come back in many games, so each is worked out once.
  const played = new Map<string, MoveDetails | null>()
  const playedAt = (fen: string, san: string): MoveDetails | null => {
    const key = `${fen}|${san}`
    let move = played.get(key)
    if (move === undefined) {
      move = describeMove(fen, san)
      played.set(key, move)
    }
    return move
  }

  const userClusters = new Map<string, MutableCluster>()
  const opponentClusters = new Map<string, MutableCluster>()

  for (const game of games) {
    const candidates = linesByColor[game.userColor]
    if (candidates.length === 0) continue

    if (!isStandardStart(game.pgn)) continue
    const sans = openingSans(game)
    if (sans.length === 0) continue

    const preferredGuideId = game.opening?.name ? guideIdForOpeningFamily(game.opening.name) : null

    let bestLine: ExpandedLine | null = null
    let bestMatched = 0
    let bestPreferred = false

    for (const line of candidates) {
      const limit = Math.min(line.sans.length, sans.length)
      let matched = 0
      while (matched < limit && line.sans[matched] === sans[matched]) matched++
      if (matched < minMatchedPlies) continue
      const isPreferred = preferredGuideId !== null && line.guideId === preferredGuideId
      if (matched > bestMatched || (matched === bestMatched && isPreferred && !bestPreferred)) {
        bestLine = line
        bestMatched = matched
        bestPreferred = isPreferred
      }
    }

    if (!bestLine) continue

    const studyKey = openingLineKey(bestLine.guideId, bestLine.lineId)
    const canDeviate = bestMatched < bestLine.steps.length && bestMatched < sans.length

    if (!canDeviate) {
      completedBookGames++
      matches.push({
        gameId: game.id,
        userColor: game.userColor,
        outcome: game.outcome,
        endTime: game.endTime,
        guideId: bestLine.guideId,
        guideName: bestLine.guideName,
        lineId: bestLine.lineId,
        lineTitle: bestLine.lineTitle,
        studyKey,
        matchedPlies: bestMatched,
        deviationPly: null,
        deviator: null,
        playedSan: null,
        playedUci: null,
        expectedSan: null,
        expectedUci: null,
        expectedNote: null,
      })
      continue
    }

    const expectedStep = bestLine.steps[bestMatched]!
    const playedMove = playedAt(expectedStep.fenBefore, sans[bestMatched]!)
    // Only a damaged PGN has an illegal move here.
    if (!playedMove) continue
    const deviationPly = bestMatched + 1
    const deviator: Deviator = expectedStep.side === game.userColor ? 'user' : 'opponent'

    if (deviator === 'user') userDeviationCount++
    else opponentDeviationCount++

    matches.push({
      gameId: game.id,
      userColor: game.userColor,
      outcome: game.outcome,
      endTime: game.endTime,
      guideId: bestLine.guideId,
      guideName: bestLine.guideName,
      lineId: bestLine.lineId,
      lineTitle: bestLine.lineTitle,
      studyKey,
      matchedPlies: bestMatched,
      deviationPly,
      deviator,
      playedSan: playedMove.san,
      playedUci: playedMove.uci,
      expectedSan: expectedStep.san,
      expectedUci: expectedStep.uci,
      expectedNote: expectedStep.note,
    })

    const targetMap = deviator === 'user' ? userClusters : opponentClusters
    const clusterKey = `${bestLine.guideId}:${deviationPly}:${expectedStep.uci}:${playedMove.uci}`
    let cluster = targetMap.get(clusterKey)
    if (!cluster) {
      cluster = {
        guideId: bestLine.guideId,
        guideName: bestLine.guideName,
        lineId: bestLine.lineId,
        lineTitle: bestLine.lineTitle,
        studyKey,
        userColor: game.userColor,
        deviationPly,
        moveNumber: Math.ceil(deviationPly / 2),
        deviator,
        playedSan: playedMove.san,
        playedUci: playedMove.uci,
        expectedSan: expectedStep.san,
        expectedUci: expectedStep.uci,
        expectedNote: expectedStep.note,
        count: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        lastSeenAt: game.endTime,
        gameIds: [],
      }
      targetMap.set(clusterKey, cluster)
    }

    cluster.count++
    if (game.outcome === 'win') cluster.wins++
    else if (game.outcome === 'draw') cluster.draws++
    else cluster.losses++
    if (game.endTime > cluster.lastSeenAt) cluster.lastSeenAt = game.endTime
    cluster.gameIds.push(game.id)
  }

  const finalize = (
    map: Map<string, MutableCluster>,
    prioritizeLowWinRate: boolean,
  ): RepertoireDeviationCluster[] =>
    [...map.entries()]
      .map(([key, c]) => ({
        key,
        ...c,
        winRate: c.count > 0 ? c.wins / c.count : 0,
        scoreRate: c.count > 0 ? (c.wins + 0.5 * c.draws) / c.count : 0,
      }))
      .sort(
        (a, b) =>
          b.count - a.count ||
          (prioritizeLowWinRate ? a.winRate - b.winRate : 0) ||
          b.lastSeenAt - a.lastSeenAt ||
          a.key.localeCompare(b.key),
      )
      .slice(0, maxClusters)

  return {
    totalGames: games.length,
    matchedGames: matches.length,
    completedBookGames,
    userDeviationCount,
    opponentDeviationCount,
    matches,
    topUserDeviations: finalize(userClusters, true),
    topOpponentDeviations: finalize(opponentClusters, false),
  }
}
