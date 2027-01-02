import { KID_PATH, nodeOf, type NodeId } from './path'
import { daysOf, type GameResult, type QuestionNote, type Visit, type WrongTry } from './visits'

/**
 * From the visits to the few words a grown-up reads: where it went smoothly, where the child got
 * stuck, and where it may have been bored. Boredom is a guess and is always called one. The child
 * never sees any of this.
 */

export type Mark = 'easy' | 'stuck' | 'bored'

/** All limits in one place; they are guesses, to be tuned with real children. */
export const SIGNALS = {
  /** With less than this there is no mark. */
  minPlayedMs: 60_000,
  minAnswered: 4,
  /** Trouble with a question: slow wrong answers plus hints. From here on it was hard. */
  hardQuestion: 2,
  /** So many hard questions, or one with this much trouble (the answer was shown): stuck. */
  hardQuestions: 2,
  veryHard: 3,
  /** Rounds without a win in a small game. */
  lostRounds: 2,
  /** Smooth: this share of the questions at the first try, without a hint. */
  easyShare: 0.8,
  /** Maybe bored: wrong answers in a row without looking, or so many long pauses in one visit. */
  fastRun: 2,
  lulls: 2,
  /** Whoever comes back this soon has not left (a reload, a wrong tap on the way out). */
  backWithinMs: 10 * 60_000,
} as const

export type Reason =
  /** Several tries at some questions. */
  | 'hard'
  /** Did not win the small game. */
  | 'lost'
  /** Knows the stops of the region but did not win its game. */
  | 'carry'
  /** Left in the middle. */
  | 'left'
  /** Answered without looking. */
  | 'fast'
  /** Long pauses. */
  | 'lull'

export interface QuestionReport {
  id: string
  wrongs: number
  hints: number
  slowWrongs: number
  /** Slow wrong answers plus hints. */
  trouble: number
  firstMs: number | null
  tries: readonly WrongTry[]
}

export interface StopReport {
  stopId: NodeId
  playedMs: number
  visits: readonly Visit[]
  /** Came back on its own after finishing. */
  replays: number
  /** Where the child left in the middle and did not come back soon. */
  leaves: readonly string[]
  /** In the order they were first asked. */
  questions: readonly QuestionReport[]
  results: readonly GameResult[]
  mark: Mark | null
  reason: Reason | null
  /** Bored although the answers were right: perhaps too easy. */
  tooEasy: boolean
}

export interface Journey {
  playedMs: number
  days: number
  /** The place with the most trouble among those with the mark `stuck`. */
  hardest: NodeId | null
  /** Visited places, in the order of the path. */
  stops: readonly StopReport[]
}

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0)

function questionsOf(visits: readonly Visit[]): QuestionReport[] {
  const merged = new Map<string, QuestionNote>()
  for (const note of visits.flatMap((v) => v.questions)) {
    const known = merged.get(note.id)
    merged.set(
      note.id,
      known
        ? {
            ...known,
            wrongs: known.wrongs + note.wrongs,
            fast: known.fast + note.fast,
            hints: known.hints + note.hints,
            right: known.right || note.right,
            firstMs: known.firstMs ?? note.firstMs,
            tries: [...known.tries, ...note.tries],
          }
        : note,
    )
  }
  return [...merged.values()].map(({ id, wrongs, fast, hints, firstMs, tries }) => ({
    id,
    wrongs,
    hints,
    slowWrongs: wrongs - fast,
    trouble: wrongs - fast + hints,
    firstMs,
    tries,
  }))
}

/** Where the child stopped in the middle, unless it came back soon. `visits`: one place, in order. */
function leavesOf(visits: readonly Visit[], now: number): string[] {
  return visits
    .filter((visit, i) => {
      const next = visits[i + 1]?.startedAt ?? now
      return !visit.done && next - visit.endedAt > SIGNALS.backWithinMs
    })
    .flatMap((visit) => visit.at ?? [])
}

type Verdict = Pick<StopReport, 'mark' | 'reason' | 'tooEasy'>
const NOTHING: Verdict = { mark: null, reason: null, tooEasy: false }

/** At most one mark. Being stuck is measured, being bored is guessed, so stuck comes first. */
function judge(
  visits: readonly Visit[],
  questions: readonly QuestionReport[],
  leaves: readonly string[],
  results: readonly GameResult[],
): Verdict {
  if (sum(visits.map((v) => v.playedMs)) < SIGNALS.minPlayedMs) return NOTHING
  const answered = questions.length >= SIGNALS.minAnswered
  const won = results.includes('won')

  const hard = questions.filter((q) => q.trouble >= SIGNALS.hardQuestion).length
  const veryHard = questions.some((q) => q.trouble >= SIGNALS.veryHard)
  if (answered && (hard >= SIGNALS.hardQuestions || veryHard)) {
    return { mark: 'stuck', reason: 'hard', tooEasy: false }
  }
  if (!won && results.length >= SIGNALS.lostRounds) {
    return { mark: 'stuck', reason: 'lost', tooEasy: false }
  }

  const smooth = questions.filter((q) => q.wrongs === 0 && q.hints === 0).length
  const easy = answered && smooth >= questions.length * SIGNALS.easyShare
  const bored: Reason | null = visits.some((v) => v.fastRun >= SIGNALS.fastRun)
    ? 'fast'
    : leaves.length > 0
      ? 'left'
      : visits.some((v) => v.lulls >= SIGNALS.lulls)
        ? 'lull'
        : null
  if (bored) return { mark: 'bored', reason: bored, tooEasy: easy }

  const finished = visits.some((v) => v.done)
  return finished && (easy || results[0] === 'won')
    ? { mark: 'easy', reason: null, tooEasy: false }
    : NOTHING
}

/** Everything the grown-up's page shows, from the stored visits. */
export function journeyOf(all: readonly Visit[], now: number): Journey {
  const visits = all.toSorted((a, b) => a.startedAt - b.startedAt)
  const reports = KID_PATH.flatMap(({ id }): StopReport[] => {
    const here = visits.filter((v) => v.stopId === id)
    if (here.length === 0) return []
    // Coming back later for fun says nothing about the first time.
    const first = here.filter((v) => !v.replay && v.kind !== 'star')
    const questions = questionsOf(first)
    const leaves = leavesOf(first, now)
    const results = here.flatMap((v) => v.results)
    return [
      {
        stopId: id,
        playedMs: sum(here.map((v) => v.playedMs)),
        visits: here,
        replays: here.filter((v) => v.replay && v.kind !== 'star').length,
        leaves,
        questions,
        results,
        ...judge(first, questions, leaves, results),
      },
    ]
  })
  const stops = reports.map((report) => (carries(report, reports) ? report : notCarried(report)))
  const trouble = ({ questions, results }: StopReport) =>
    sum(questions.map((q) => q.trouble)) + results.filter((r) => r !== 'won').length
  const stuck = stops.filter((s) => s.mark === 'stuck')
  return {
    playedMs: sum(visits.map((v) => v.playedMs)),
    days: daysOf(visits),
    hardest: stuck.toSorted((a, b) => trouble(b) - trouble(a))[0]?.stopId ?? null,
    stops,
  }
}

const notCarried = (report: StopReport): StopReport => ({ ...report, reason: 'carry' })

/** False for a lost game in a region whose stops all went without getting stuck. */
function carries(report: StopReport, all: readonly StopReport[]): boolean {
  if (report.reason !== 'lost') return true
  const region = nodeOf(report.stopId)!.region
  const lessons = all.filter((r) => r !== report && nodeOf(r.stopId)!.region === region)
  return lessons.length === 0 || lessons.some((r) => r.mark === 'stuck')
}
