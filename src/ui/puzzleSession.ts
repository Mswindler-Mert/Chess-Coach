import { Chess, type Square } from 'chess.js'
import { useEffect, useMemo, useState } from 'react'
import { explainMistake, type MistakeCoaching } from '../core/analysis/coachExplain'
import { describeMove, type MoveDetails } from '../core/analysis/explainMove'
import { motifWeakness, weaknessPriority, type MotifWeakness } from '../core/training/errorPatterns'
import {
  planPuzzles,
  recordAttempt,
  type PuzzleProgress,
  type PuzzleQueue,
} from '../core/training/leitner'
import {
  commitHistoryIfUnchanged,
  EMPTY_HISTORY,
  filterPuzzles,
  resolveCurrentPuzzle,
  stepHistoryNext,
  stepHistoryPrev,
  type Puzzle,
  type PuzzleFilter,
  type PuzzleHistoryState,
} from '../core/training/puzzles'
import {
  buildRecurringMistakeReport,
  type RecurringMistakeReport,
} from '../core/training/recurringMistakes'
import { isAbortError } from '../core/util/chunked'
import { getAnalysisDepth } from '../db/analyses'
import { recordCategoryActivity } from '../db/daily'
import { listPuzzleProgress, loadPuzzles, savePuzzleProgress, type PuzzleSet } from '../db/puzzles'
import { judgeAttempt, type JudgeOutcome } from '../engine/judge'
import { getSharedEngine } from '../engine/shared'
import { buildPrioritizedPuzzleQueue } from './gameViewModel'
import { playMoveSan, playSound } from './sound'

/** Delay before animating the opponent's last move when a fresh puzzle opens. */
const OPPONENT_MOVE_DELAY_MS = 350

export type Answer =
  | { status: 'solving' }
  | { status: 'checking'; uci: string; san: string; fen: string }
  | {
      status: 'done'
      uci: string | null
      san: string | null
      fen: string
      result: JudgeOutcome
      /** Solved only after a first wrong try (counts as a miss for spaced repetition). */
      retried?: boolean
    }
  | { status: 'error'; message: string }

export type OnAnswered = (
  puzzle: Puzzle,
  answer: Answer,
  correct: boolean,
  /** Whether spaced repetition and the session score count it as solved. */
  credited?: boolean,
) => void

export interface PuzzleSession {
  /** One reference time per visit, so the queue does not shift while it is open. */
  now: number
  /** `null` while loading. */
  set: PuzzleSet | null
  progress: Map<string, PuzzleProgress> | null
  filteredPuzzles: Puzzle[]
  plan: PuzzleQueue | null
  recurringReport: RecurringMistakeReport | null
  current: Puzzle | null
  canPrev: boolean
  canNext: boolean
  sessionAnswers: ReadonlyMap<string, Answer>
  session: { correct: number; total: number; streak: number }
  onAnswered: OnAnswered
  onPrev: () => void
  onNext: () => void
  /** Starts again from the top of the queue, e.g. after the filter changed. */
  resetHistory: () => void
}

/**
 * One visit to the puzzles: loads them, orders the queue (due reviews, repeated mistakes, weakest
 * motifs) and saves every first answer. Shared by the full page and the phone view.
 */
export function usePuzzleSession(
  username: string,
  filter: PuzzleFilter,
  /** Open this puzzle first, even when its next review is not due yet. */
  startId?: string,
  /** Only this game's mistakes: all of them, in the order they were played. */
  gameId?: string,
): PuzzleSession {
  const [now] = useState(() => Date.now())
  const [set, setSet] = useState<PuzzleSet | null>(null)
  const [progress, setProgress] = useState<Map<string, PuzzleProgress> | null>(null)
  const [history, setHistory] = useState<PuzzleHistoryState>(() =>
    startId ? { ids: [startId], index: 0 } : EMPTY_HISTORY,
  )
  const [sessionAnswers, setSessionAnswers] = useState<Map<string, Answer>>(() => new Map())
  const [session, setSession] = useState({ correct: 0, total: 0, streak: 0 })
  // Weakest motifs, taken once when the page loads so the queue does not reshuffle mid-session.
  const [weakness, setWeakness] = useState<MotifWeakness[] | null>(null)

  useEffect(() => {
    void getSharedEngine().catch(() => undefined)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void Promise.all([
      loadPuzzles(username, now, { signal: controller.signal, gameId }),
      listPuzzleProgress(username),
    ])
      .then(([puzzles, saved]) => {
        if (controller.signal.aborted) return
        setSet(puzzles)
        setProgress(saved)
        setWeakness(motifWeakness(puzzles.puzzles, saved))
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) throw error
      })
    return () => controller.abort()
  }, [username, now, gameId])

  const freshPriority = useMemo(
    () => (weakness ? weaknessPriority(weakness) : undefined),
    [weakness],
  )
  const filteredPuzzles = useMemo(
    () => (set ? filterPuzzles(set.puzzles, filter) : []),
    [set, filter],
  )
  const recurringReport = useMemo(
    () => (set ? buildRecurringMistakeReport(set.puzzles) : null),
    [set],
  )
  const plan = useMemo(
    () =>
      set && progress && weakness
        ? planPuzzles(filteredPuzzles, progress, now, freshPriority)
        : null,
    [set, progress, weakness, filteredPuzzles, now, freshPriority],
  )
  const prioritizedQueue = useMemo(
    () =>
      gameId
        ? filteredPuzzles
        : plan && progress
          ? buildPrioritizedPuzzleQueue(filteredPuzzles, plan.queue, recurringReport, progress, now)
          : [],
    [gameId, plan, progress, filteredPuzzles, recurringReport, now],
  )

  const resolved = useMemo(
    () =>
      set && plan
        ? resolveCurrentPuzzle(history, set.puzzles, prioritizedQueue)
        : { puzzle: null, history },
    [history, set, plan, prioritizedQueue],
  )
  const current = resolved.puzzle
  const activeHistory = resolved.history

  function onAnswered(puzzle: Puzzle, finalAnswer: Answer, correct: boolean, credited = correct) {
    const firstAttempt = !sessionAnswers.has(puzzle.id)
    setSessionAnswers((prev) => new Map(prev).set(puzzle.id, finalAnswer))
    setHistory((latest) => commitHistoryIfUnchanged(latest, history, activeHistory))
    if (!firstAttempt) return

    playSound(correct ? 'correct' : 'wrong')
    void recordCategoryActivity('puzzles')
    setSession((s) => ({
      correct: s.correct + (credited ? 1 : 0),
      total: s.total + 1,
      streak: credited ? s.streak + 1 : 0,
    }))
    const saved = progress?.get(puzzle.id)
    // Solving a hand-picked puzzle again before its review is due must not push the review away.
    if ((gameId || puzzle.id === startId) && credited && saved && saved.dueAt > now) return
    const next = recordAttempt(saved, { puzzleId: puzzle.id, username }, credited, Date.now())
    setProgress((map) => new Map(map).set(puzzle.id, next))
    void savePuzzleProgress(next)
  }

  return {
    now,
    set,
    progress,
    filteredPuzzles,
    plan,
    recurringReport,
    current,
    canPrev: activeHistory.index > 0,
    canNext: Boolean(
      plan &&
      ((activeHistory.index >= 0 && activeHistory.index < activeHistory.ids.length - 1) ||
        // One game is a closed round: it ends when every mistake was shown once.
        prioritizedQueue.some((p) =>
          gameId ? !activeHistory.ids.includes(p.id) : p.id !== current?.id,
        )),
    ),
    sessionAnswers,
    session,
    onAnswered,
    onPrev: () => setHistory(stepHistoryPrev(activeHistory)),
    onNext: () => {
      if (plan) setHistory(stepHistoryNext(activeHistory, prioritizedQueue))
    },
    // Fresh object so a late onAnswered from the previous filter sees a reference change.
    resetHistory: () => setHistory({ ids: [], index: -1 }),
  }
}

export interface OpponentLastMove {
  from: string
  to: string
  san: string
  uci: string
  fenBefore: string
  details: MoveDetails | null
}

export interface PuzzleAttempt {
  answer: Answer
  coaching: MistakeCoaching | null
  /** The opponent's move that led to the position; played on the board first. */
  opponentLastMove: OpponentLastMove | null
  introDone: boolean
  solving: boolean
  canMove: boolean
  /** Piece code prefix of the user's colour, "w" or "b". */
  myPrefix: 'w' | 'b'
  selected: Square | null
  setSelected: (square: Square | null) => void
  targets: { to: Square; capture: boolean }[]
  /** The first wrong try: the move bounces back and the user gets one more go. */
  miss: { uci: string; san: string } | null
  hintLevel: 0 | 1 | 2
  setHintLevel: (level: 0 | 1 | 2) => void
  tryMove: (from: string, to: string) => boolean
  onReveal: () => void
  onSquareClick: (square: string, pieceType: string | undefined) => void
}

/** Solving one puzzle on the board: selecting, moving, one retry, hints and giving up. */
export function usePuzzleAttempt({
  puzzle,
  initialAnswer,
  onAnswered,
  onDone,
}: {
  puzzle: Puzzle
  initialAnswer?: Answer
  onAnswered: OnAnswered
  /** Called right before `onAnswered`, to set up the review of the answer. */
  onDone?: (correct: boolean) => void
}): PuzzleAttempt {
  const [answer, setAnswer] = useState<Answer>(() => initialAnswer ?? { status: 'solving' })
  const [selected, setSelected] = useState<Square | null>(null)
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0)
  const [miss, setMiss] = useState<{ uci: string; san: string } | null>(null)

  const coaching = useMemo(
    () =>
      explainMistake({
        fen: puzzle.fen,
        color: puzzle.color,
        playedUci: puzzle.played.uci,
        bestUci: puzzle.solution.uci,
        bestPv: puzzle.solutionPvUci,
        afterPlayedPv: puzzle.refutationUci,
        motifs: puzzle.motifs,
      }),
    [puzzle],
  )

  const opponentLastMove = useMemo<OpponentLastMove | null>(() => {
    if (puzzle.moves.length === 0) return null
    try {
      const chess = new Chess(puzzle.startFen)
      for (const uci of puzzle.moves) {
        chess.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci.slice(4, 5) : undefined,
        })
      }
      const last = chess.undo()
      const uci = puzzle.moves[puzzle.moves.length - 1]
      if (!last || !uci) return null
      const fenBefore = chess.fen()
      return {
        from: last.from,
        to: last.to,
        san: last.san,
        uci,
        fenBefore,
        details: describeMove(fenBefore, uci),
      }
    } catch {
      return null
    }
  }, [puzzle.startFen, puzzle.moves])

  const [introDone, setIntroDone] = useState(
    () => Boolean(initialAnswer) || opponentLastMove === null,
  )

  useEffect(() => {
    if (introDone || !opponentLastMove) return
    const id = window.setTimeout(() => {
      setIntroDone(true)
      playMoveSan(opponentLastMove.san)
    }, OPPONENT_MOVE_DELAY_MS)
    return () => window.clearTimeout(id)
  }, [introDone, opponentLastMove])

  const myPrefix = puzzle.color === 'white' ? 'w' : 'b'
  const solving = answer.status === 'solving'
  const canMove = solving && introDone

  const targets = useMemo<{ to: Square; capture: boolean }[]>(() => {
    if (!selected) return []
    return new Chess(puzzle.fen)
      .moves({ square: selected, verbose: true })
      .map((m) => ({ to: m.to, capture: Boolean(m.captured) || m.flags.includes('e') }))
  }, [puzzle.fen, selected])

  function tryMove(from: string, to: string): boolean {
    if (!canMove) return false
    const chess = new Chess(puzzle.fen)
    let move
    try {
      // Promote to a queen; under-promotion is never the answer at this level.
      move = chess.move({ from, to, promotion: 'q' })
    } catch {
      return false
    }
    setSelected(null)
    const attempt = { uci: move.lan, san: move.san, fen: chess.fen() }
    setAnswer({ status: 'checking', ...attempt })
    void (async () => {
      try {
        const depth = await getAnalysisDepth()
        const result = await judgeAttempt(puzzle, attempt.uci, attempt.fen, depth)
        if (!result.correct && !miss) {
          setMiss({ uci: attempt.uci, san: attempt.san })
          setAnswer({ status: 'solving' })
          playSound('wrong')
          return
        }
        const retried = miss !== null
        const finalAnswer: Answer = { status: 'done', ...attempt, result, retried }
        setAnswer(finalAnswer)
        onDone?.(result.correct)
        onAnswered(puzzle, finalAnswer, result.correct, result.correct && !retried)
      } catch (error) {
        setAnswer({
          status: 'error',
          message: error instanceof Error ? error.message : String(error),
        })
      }
    })()
    return true
  }

  function onReveal() {
    setIntroDone(true)
    setSelected(null)
    const finalAnswer: Answer = {
      status: 'done',
      uci: null,
      san: null,
      fen: puzzle.fen,
      result: {
        correct: false,
        exact: false,
        loss: 0,
        attemptScore: null,
        attemptPvUci: [],
      },
    }
    setAnswer(finalAnswer)
    onDone?.(false)
    onAnswered(puzzle, finalAnswer, false)
  }

  function onSquareClick(square: string, pieceType: string | undefined) {
    if (!canMove) return
    if (selected && targets.some((target) => target.to === square) && tryMove(selected, square)) {
      return
    }
    setSelected(pieceType?.startsWith(myPrefix) ? (square as Square) : null)
  }

  return {
    answer,
    coaching,
    opponentLastMove,
    introDone,
    solving,
    canMove,
    myPrefix,
    selected,
    setSelected,
    targets,
    miss,
    hintLevel,
    setHintLevel,
    tryMove,
    onReveal,
    onSquareClick,
  }
}
