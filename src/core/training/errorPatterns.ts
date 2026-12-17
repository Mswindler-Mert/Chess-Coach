import { Chess, type PieceSymbol } from 'chess.js'
import { buildLineSteps, describeMove } from '../analysis/explainMove'
import type { Motif } from '../analysis/motifs'
import type { Phase } from '../analysis/types'
import type { PuzzleProgress } from './leitner'
import type { Puzzle } from './puzzles'

/** A pattern is only reported once it happened this many times (fewer is noise). */
export const MIN_REPEATS = 3

/** What happened right before the mistake. */
export type Trigger = 'after-check' | 'time-pressure' | 'quiet'

/**
 * What kind of mistake a move was, independent of the exact position: two mistakes with the same
 * signature count as "the same mistake again".
 */
export interface ErrorSignature {
  /** Main motif, or null when the move has none. */
  motif: Motif | null
  /**
   * The piece that matters: for a lost piece, the user's piece that falls; for a missed win, the
   * opponent's piece that could have been taken. Pawns are ignored (too common to be a pattern).
   */
  piece: Exclude<PieceSymbol, 'p' | 'k'> | null
  /**
   * The opponent's piece that takes the user's piece straight away (lost-piece mistakes only);
   * null when the piece falls a few moves later.
   */
  taker: Exclude<PieceSymbol, 'k'> | null
  trigger: Trigger
  phase: Phase
}

/** Grouping key: motif + piece + taker. Trigger and phase describe a group, they do not split it. */
export function signatureKey(sig: ErrorSignature): string {
  return `${sig.motif ?? 'none'}|${sig.piece ?? '-'}|${sig.taker ?? '-'}`
}

const LOSING_MOTIFS: readonly Motif[] = [
  'hanging-piece',
  'allowed-fork',
  'allowed-pin',
  'allowed-skewer',
  'overloaded-piece',
]
const MISSED_MOTIFS: readonly Motif[] = [
  'missed-free-piece',
  'missed-fork',
  'missed-pin',
  'missed-skewer',
]

/** Tactics that explain *how* a piece is lost; they say more than "hanging piece". */
const SPECIFIC_LOSSES: readonly Motif[] = ['allowed-fork', 'allowed-pin', 'allowed-skewer']

/**
 * The motif a mistake is grouped by: the first one in priority order, except that a fork, pin or
 * skewer wins over a plain hanging piece (a knight fork that takes a rook is a fork lesson).
 */
export function mainMotif(puzzle: Puzzle): Motif | null {
  // Time pressure is a trigger, and a blown winning position is an outcome: neither says what
  // the mistake was.
  const motifs = puzzle.motifs.filter((m) => m !== 'time-pressure' && m !== 'blew-winning-position')
  if (motifs[0] === 'hanging-piece') {
    const specific = motifs.find((m) => SPECIFIC_LOSSES.includes(m))
    if (specific) return specific
  }
  return motifs[0] ?? null
}

function bigPiece(piece: PieceSymbol | null | undefined): ErrorSignature['piece'] {
  return piece && piece !== 'p' && piece !== 'k' ? piece : null
}

function triggerOf(puzzle: Puzzle): Trigger {
  if (puzzle.motifs.includes('time-pressure')) return 'time-pressure'
  try {
    // Cheap on purpose (no game replay): this runs for every puzzle.
    if (new Chess(puzzle.fen).inCheck()) return 'after-check'
  } catch {
    // Unreadable position: no trigger.
  }
  return 'quiet'
}

/** The user's biggest piece the opponent takes in the first moves of the refutation, and with what. */
function lostPiece(puzzle: Puzzle): {
  piece: ErrorSignature['piece']
  taker: ErrorSignature['taker']
} {
  const played = describeMove(puzzle.fen, puzzle.played.uci)
  if (!played) return { piece: null, taker: null }
  const steps = buildLineSteps(played.fenAfter, puzzle.refutationUci, 4)
  let best: { piece: ErrorSignature['piece']; taker: ErrorSignature['taker'] } = {
    piece: null,
    taker: null,
  }
  const values: Record<string, number> = { n: 3, b: 3, r: 5, q: 9 }
  // Opponent moves are the even steps (0, 2) of the refutation line.
  for (const step of [steps[0], steps[2]]) {
    const piece = bigPiece(step?.move.captured)
    if (!step || !piece) continue
    if (!best.piece || (values[piece] ?? 0) > (values[best.piece] ?? 0)) {
      // The taker only counts when the piece falls at once: a capture after a forcing move (a check
      // that makes the queen block, …) is not "left where it can be taken".
      best = { piece, taker: step === steps[0] && step.move.piece !== 'k' ? step.move.piece : null }
    }
  }
  return best
}

export function errorSignature(puzzle: Puzzle): ErrorSignature {
  const motif = mainMotif(puzzle)
  let piece: ErrorSignature['piece'] = null
  let taker: ErrorSignature['taker'] = null
  if (motif && LOSING_MOTIFS.includes(motif)) {
    ;({ piece, taker } = lostPiece(puzzle))
  } else if (motif && MISSED_MOTIFS.includes(motif)) {
    piece = bigPiece(describeMove(puzzle.fen, puzzle.solution.uci)?.captured)
  }
  return { motif, piece, taker, trigger: triggerOf(puzzle), phase: puzzle.phase }
}

export interface ErrorPattern {
  key: string
  signature: ErrorSignature
  /** Mistakes with this signature, newest first. */
  puzzleIds: string[]
  count: number
  /** How many of them happened in the last 7 days. */
  lastWeek: number
  /** The most common trigger and how many mistakes it covers (null when it is "quiet"). */
  mainTrigger: { trigger: Exclude<Trigger, 'quiet'>; count: number } | null
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Groups the user's mistakes by signature and keeps the ones that repeat at least `MIN_REPEATS`
 * times, most frequent first. Mistakes without a motif are left out: "you blundered again" with no
 * reason is not useful.
 */
export function findErrorPatterns(
  puzzles: readonly Puzzle[],
  now: number,
  signatures: ReadonlyMap<string, ErrorSignature> = signaturesOf(puzzles),
): ErrorPattern[] {
  const groups = new Map<string, Puzzle[]>()
  for (const puzzle of puzzles) {
    const sig = signatures.get(puzzle.id)
    if (!sig?.motif) continue
    const key = signatureKey(sig)
    const list = groups.get(key)
    if (list) list.push(puzzle)
    else groups.set(key, [puzzle])
  }

  const patterns: ErrorPattern[] = []
  for (const [key, list] of groups) {
    if (list.length < MIN_REPEATS) continue
    list.sort((a, b) => b.endTime - a.endTime || b.ply - a.ply)
    const first = signatures.get(list[0]!.id)!
    const triggers = new Map<Exclude<Trigger, 'quiet'>, number>()
    for (const p of list) {
      const trigger = signatures.get(p.id)?.trigger
      if (trigger && trigger !== 'quiet') triggers.set(trigger, (triggers.get(trigger) ?? 0) + 1)
    }
    const top = [...triggers.entries()].sort((a, b) => b[1] - a[1])[0]
    patterns.push({
      key,
      signature: { ...first, trigger: top?.[0] ?? 'quiet' },
      puzzleIds: list.map((p) => p.id),
      count: list.length,
      lastWeek: list.filter((p) => p.endTime >= now - 7 * DAY_MS).length,
      // Only worth saying when the trigger covers at least half of the group.
      mainTrigger: top && top[1] * 2 >= list.length ? { trigger: top[0], count: top[1] } : null,
    })
  }
  // More specific signatures (with a piece) win ties: "queen to a bishop" beats "a hanging piece".
  return patterns.sort(
    (a, b) =>
      b.count - a.count ||
      Number(b.signature.piece !== null) - Number(a.signature.piece !== null) ||
      a.key.localeCompare(b.key),
  )
}

export function signaturesOf(puzzles: readonly Puzzle[]): Map<string, ErrorSignature> {
  return new Map(puzzles.map((p) => [p.id, errorSignature(p)]))
}

/** The repeating pattern a puzzle belongs to, if any. */
export function patternOf(
  puzzleId: string,
  patterns: readonly ErrorPattern[],
): ErrorPattern | null {
  return patterns.find((p) => p.puzzleIds.includes(puzzleId)) ?? null
}

export interface MotifWeakness {
  motif: Motif
  /** Mistakes with this motif in the games. */
  mistakes: number
  attempts: number
  failures: number
  /** Beta(1, 1)-smoothed share of failed puzzle attempts: (failures + 1) / (attempts + 2). */
  failRate: number
  /** Mistakes × fail rate: how much practising this motif should pay off. */
  score: number
}

/**
 * How weak the user is per motif: how often the mistake happens in games, times how often its
 * puzzles still go wrong (smoothed so that one failed try does not mark a motif as a weakness).
 */
export function motifWeakness(
  puzzles: readonly Puzzle[],
  progress: ReadonlyMap<string, PuzzleProgress>,
): MotifWeakness[] {
  const byMotif = new Map<Motif, { mistakes: number; attempts: number; failures: number }>()
  for (const puzzle of puzzles) {
    const motif = mainMotif(puzzle)
    if (!motif) continue
    const entry = byMotif.get(motif) ?? { mistakes: 0, attempts: 0, failures: 0 }
    entry.mistakes++
    const p = progress.get(puzzle.id)
    if (p) {
      entry.attempts += p.attempts
      entry.failures += p.attempts - p.correct
    }
    byMotif.set(motif, entry)
  }
  return [...byMotif.entries()]
    .map(([motif, e]) => {
      const failRate = (e.failures + 1) / (e.attempts + 2)
      return { motif, ...e, failRate, score: e.mistakes * failRate }
    })
    .sort((a, b) => b.score - a.score || a.motif.localeCompare(b.motif))
}

/**
 * Priority for new puzzles: the user's two weakest motifs come first (most frequent repeating
 * mistakes and puzzles that keep going wrong). Returns 2 / 1 / 0, higher first.
 */
export function weaknessPriority(weakness: readonly MotifWeakness[]): (puzzle: Puzzle) => number {
  const top = weakness.filter((w) => w.mistakes >= MIN_REPEATS).slice(0, 2)
  const rank = new Map(top.map((w, i) => [w.motif, top.length - i]))
  return (puzzle) => {
    const motif = mainMotif(puzzle)
    return motif ? (rank.get(motif) ?? 0) : 0
  }
}
