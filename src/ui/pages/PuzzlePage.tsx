import { Chess, type Square } from 'chess.js'
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'
import type { Phase } from '../../core/analysis/types'
import { opponentOf, type Color } from '../../core/games/model'
import {
  intervalDays,
  planPuzzles,
  recordAttempt,
  summarizeLeitner,
  type PuzzleProgress,
} from '../../core/training/leitner'
import {
  ALL_PUZZLES,
  comparePuzzleEval,
  EMPTY_HISTORY,
  filterPuzzles,
  resolveCurrentPuzzle,
  stepHistoryNext,
  stepHistoryPrev,
  type Puzzle,
  type PuzzleFilter,
  type PuzzleHistoryState,
} from '../../core/training/puzzles'
import { normalizeUsername } from '../../core/api/username'
import { isAbortError } from '../../core/util/chunked'
import { getAnalysisDepth } from '../../db/analyses'
import { getGame } from '../../db/games'
import {
  listPuzzleProgress,
  loadPuzzles,
  savePuzzleProgress,
  type PuzzleSet,
} from '../../db/puzzles'
import { recordCategoryActivity } from '../../db/daily'
import { loadErrorPatterns } from '../../db/errorPatterns'
import {
  motifWeakness,
  patternOf,
  weaknessPriority,
  type ErrorPattern,
  type MotifWeakness,
} from '../../core/training/errorPatterns'
import { judgeAttempt, type JudgeOutcome } from '../../engine/judge'
import { getSharedEngine } from '../../engine/shared'
import { formatNumber, t } from '../../i18n'
import { explainMistake, type MistakeCoaching } from '../../core/analysis/coachExplain'
import { buildLineSteps, describeMove } from '../../core/analysis/explainMove'
import { compareLines, type LineComparison } from '../../core/analysis/lineCompare'
import { isMotif, MOTIFS, type Motif } from '../../core/analysis/motifs'
import { MotifChips } from '../analysis'
import { MOVE_CLASS_TEXT } from '../analysisStyles'
import { formatDate } from '../format'
import {
  formatBalance,
  formatBestReason,
  formatCoachTip,
  formatEnemyReply,
  formatErrorPattern,
  formatLineComparison,
  formatMoveAction,
  formatMoveBadge,
  formatPlayedReason,
} from '../moveText'
import {
  buildRecurringMistakeReport,
  recurringClusterForPuzzle,
} from '../../core/training/recurringMistakes'
import { buildPrioritizedPuzzleQueue, formatRecurringClusterSignature } from '../gameViewModel'
import { routeHref } from '../router'
import { playMoveSan, playSound } from '../sound'
import { useBoardColors } from '../theme'

const SELECTED_STYLE: CSSProperties = { backgroundColor: 'rgba(255, 213, 79, 0.55)' }
const LAST_MOVE_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.4)' }
const HINT_STYLE: CSSProperties = { boxShadow: 'inset 0 0 0 4px rgba(56, 189, 248, 0.95)' }
const TARGET_STYLE: CSSProperties = {
  background: 'radial-gradient(circle, rgba(0, 0, 0, 0.28) 24%, transparent 26%)',
  cursor: 'pointer',
}
const CAPTURE_TARGET_STYLE: CSSProperties = {
  background:
    'radial-gradient(circle, transparent 72%, rgba(0, 0, 0, 0.32) 74%, rgba(0, 0, 0, 0.32) 90%, transparent 92%)',
  cursor: 'pointer',
}
/** Delay before animating the opponent's last move when a fresh puzzle opens. */
const OPPONENT_MOVE_DELAY_MS = 350
const ARROW_GOOD = 'rgba(16, 185, 129, 0.92)'
const ARROW_THREAT = 'rgba(249, 115, 22, 0.9)'
const THREAT_TARGET_STYLE: CSSProperties = {
  boxShadow: 'inset 0 0 0 4px rgba(249, 115, 22, 0.95)',
}
/** Pause between moves when a line plays itself on the board. */
const AUTOPLAY_MS = 1100
const ARROW_MINE = 'rgba(56, 189, 248, 0.92)'
const ARROW_BAD = 'rgba(244, 63, 94, 0.85)'

const PHASES: (Phase | 'all')[] = ['all', 'opening', 'middlegame', 'endgame']
const COLORS: (Color | 'all')[] = ['all', 'white', 'black']
const SESSION_GOAL = 5

type Answer =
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

export function PuzzlePage({
  username: rawUsername,
  focus,
}: {
  username: string
  /** A phase to preselect, e.g. from the dashboard's weekly focus. */
  focus?: string
}) {
  const username = normalizeUsername(rawUsername)
  if (!username) return <p className="text-rose-400">{t('home.username.invalid')}</p>
  return <PuzzleTrainer username={username} initialFilter={filterFromFocus(focus)} />
}

function filterFromFocus(focus: string | undefined): PuzzleFilter {
  if (focus?.startsWith('vs:')) return { ...ALL_PUZZLES, opponent: focus.slice(3) }
  if (isMotif(focus)) return { ...ALL_PUZZLES, motif: focus }
  return PHASES.includes(focus as Phase) ? { ...ALL_PUZZLES, phase: focus as Phase } : ALL_PUZZLES
}

function PuzzleTrainer({
  username,
  initialFilter,
}: {
  username: string
  initialFilter: PuzzleFilter
}) {
  const [now] = useState(() => Date.now())
  const [set, setSet] = useState<PuzzleSet | null>(null)
  const [progress, setProgress] = useState<Map<string, PuzzleProgress> | null>(null)
  const [filter, setFilter] = useState<PuzzleFilter>(initialFilter)
  const [history, setHistory] = useState<PuzzleHistoryState>(EMPTY_HISTORY)
  const [sessionAnswers, setSessionAnswers] = useState<Map<string, Answer>>(() => new Map())
  const [session, setSession] = useState({ correct: 0, total: 0, streak: 0 })
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [srOpen, setSrOpen] = useState(false)
  const [patterns, setPatterns] = useState<ErrorPattern[]>([])
  // Weakest motifs, taken once when the page loads so the queue does not reshuffle mid-session.
  const [weakness, setWeakness] = useState<MotifWeakness[] | null>(null)

  useEffect(() => {
    void getSharedEngine().catch(() => undefined)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void Promise.all([
      loadPuzzles(username, now, { signal: controller.signal }),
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
  }, [username, now])

  useEffect(() => {
    if (!set) return
    const controller = new AbortController()
    loadErrorPatterns(set.puzzles, now, { signal: controller.signal })
      .then((found) => {
        if (!controller.signal.aborted) setPatterns(found)
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) throw error
      })
    return () => controller.abort()
  }, [set, now])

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
      plan && progress
        ? buildPrioritizedPuzzleQueue(filteredPuzzles, plan.queue, recurringReport, progress, now)
        : [],
    [plan, progress, filteredPuzzles, recurringReport, now],
  )
  const srSummary = useMemo(
    () => (set && progress ? summarizeLeitner(filteredPuzzles, progress, now) : null),
    [set, progress, filteredPuzzles, now],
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
  const canPrev = activeHistory.index > 0
  const canNext = Boolean(
    plan &&
    ((activeHistory.index >= 0 && activeHistory.index < activeHistory.ids.length - 1) ||
      prioritizedQueue.some((p) => p.id !== current?.id)),
  )

  const topRecurring = useMemo(
    () => recurringReport?.clusters.find((c) => c.count >= 2) ?? null,
    [recurringReport],
  )
  const activeRecurring = useMemo(
    () => (current && recurringReport ? recurringClusterForPuzzle(current, recurringReport) : null),
    [current, recurringReport],
  )
  const activeRecurringRank =
    activeRecurring && recurringReport
      ? (recurringReport.rankByKey.get(activeRecurring.key) ?? 1)
      : null

  /** `credited`: whether spaced repetition and the session score count it as solved. */
  function onAnswered(puzzle: Puzzle, finalAnswer: Answer, correct: boolean, credited = correct) {
    const firstAttempt = !sessionAnswers.has(puzzle.id)
    setSessionAnswers((prev) => new Map(prev).set(puzzle.id, finalAnswer))
    setHistory(activeHistory)
    if (!firstAttempt) return

    playSound(correct ? 'correct' : 'wrong')
    void recordCategoryActivity('puzzles')
    setSession((s) => ({
      correct: s.correct + (credited ? 1 : 0),
      total: s.total + 1,
      streak: credited ? s.streak + 1 : 0,
    }))
    const next = recordAttempt(
      progress?.get(puzzle.id),
      { puzzleId: puzzle.id, username },
      credited,
      Date.now(),
    )
    setProgress((map) => new Map(map).set(puzzle.id, next))
    void savePuzzleProgress(next)
  }

  function onPrev() {
    setHistory(stepHistoryPrev(activeHistory))
  }

  function onNext() {
    if (!plan) return
    setHistory(stepHistoryNext(activeHistory, prioritizedQueue))
  }

  function onFilter(next: PuzzleFilter) {
    setFilter(next)
    setHistory(EMPTY_HISTORY)
  }

  const back = (
    <a
      href={routeHref({ name: 'games', username })}
      className="self-start text-sm text-emerald-400 hover:underline"
    >
      ← {t('nav.backToGames')}
    </a>
  )

  if (!set || !plan) {
    return (
      <div className="flex min-w-0 flex-col gap-3">
        {back}
        <p className="text-slate-400">{t('puzzles.loading')}</p>
      </div>
    )
  }

  const filtered = filteredPuzzles.length
  const activeFilterCount =
    (filter.phase !== 'all' ? 1 : 0) +
    (filter.color !== 'all' ? 1 : 0) +
    (filter.motif !== 'all' ? 1 : 0)
  const srTooltip =
    srSummary && srSummary.total > 0
      ? [
          t('puzzles.sr.due', { count: srSummary.dueOrFresh }),
          t('puzzles.sr.box1', { count: srSummary.day1 }),
          t('puzzles.sr.box3', { count: srSummary.day3 }),
          t('puzzles.sr.box7', { count: srSummary.day7Plus }),
        ].join(' · ')
      : undefined

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <header className="flex min-w-0 flex-col gap-2">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="min-w-0 break-words text-2xl font-bold">{t('puzzles.title')}</h1>
            <p className="min-w-0 break-words text-sm text-slate-400">
              {t('puzzles.queue', { due: plan.due, fresh: plan.fresh })}
            </p>
            {srSummary && srSummary.total > 0 && (
              <button
                type="button"
                aria-expanded={srOpen}
                title={srTooltip}
                onClick={() => setSrOpen((v) => !v)}
                className="inline-flex min-h-7 items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 font-mono text-xs font-semibold text-amber-200 transition-colors hover:border-slate-500"
              >
                📦 {srSummary.dueOrFresh}
              </button>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((v) => !v)}
              className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                filtersOpen || activeFilterCount > 0
                  ? 'border-emerald-500/60 bg-emerald-600/20 text-emerald-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
              }`}
            >
              {t('puzzles.filters')}
              {activeFilterCount > 0 && ` · ${activeFilterCount}`}
            </button>
            <a
              href={routeHref({ name: 'tactics', username })}
              className="shrink-0 rounded-lg border border-indigo-500/50 bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-200 transition-colors hover:border-indigo-400 hover:bg-indigo-500/25"
            >
              🎓 {t('nav.tactics')} →
            </a>
          </div>
        </div>
        {srOpen && srSummary && srSummary.total > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2 text-xs">
            <span className="rounded-md bg-orange-500/20 px-2 py-0.5 font-mono font-semibold text-orange-200">
              {t('puzzles.sr.due', { count: srSummary.dueOrFresh })}
            </span>
            <span className="rounded-md bg-sky-500/20 px-2 py-0.5 font-mono font-semibold text-sky-200">
              {t('puzzles.sr.box1', { count: srSummary.day1 })}
            </span>
            <span className="rounded-md bg-teal-500/20 px-2 py-0.5 font-mono font-semibold text-teal-200">
              {t('puzzles.sr.box3', { count: srSummary.day3 })}
            </span>
            <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono font-semibold text-emerald-200">
              {t('puzzles.sr.box7', { count: srSummary.day7Plus })}
            </span>
          </div>
        )}
      </header>

      {filter.opponent && filter.opponent !== 'all' && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-fuchsia-500/40 bg-fuchsia-950/25 px-4 py-2.5">
          <span className="min-w-0 break-words text-sm font-semibold text-fuchsia-200">
            {t('puzzles.opponentBanner', { opponent: filter.opponent })}
          </span>
          <button
            type="button"
            onClick={() => onFilter({ ...filter, opponent: 'all' })}
            className="text-xs font-medium text-fuchsia-300 hover:underline"
          >
            {t('puzzles.opponentClear')}
          </button>
        </div>
      )}

      {filtersOpen && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3">
          <Filters filter={filter} onChange={onFilter} puzzles={set.puzzles} />
        </div>
      )}

      {topRecurring && (
        <section className="flex flex-col gap-1.5 rounded-xl border border-amber-500/35 bg-amber-950/20 px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-bold tracking-wider text-amber-300 uppercase">
                🎯 {t('puzzles.recurring.title')}
              </span>
              <span className="rounded-full border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 font-mono font-semibold text-amber-100">
                {t('puzzles.recurring.badge', { rank: 1, count: topRecurring.count })}
              </span>
              <span className="font-semibold text-slate-100">
                {formatRecurringClusterSignature(topRecurring)}
              </span>
            </div>
            {activeRecurring && activeRecurringRank !== null && (
              <span className="rounded-full border border-emerald-400/45 bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-200">
                {t('puzzles.recurring.badge', {
                  rank: activeRecurringRank,
                  count: activeRecurring.count,
                })}
              </span>
            )}
          </div>
          <p className="text-slate-300">
            {activeRecurring
              ? t('puzzles.recurring.activeHint', {
                  count: activeRecurring.count,
                  signature: formatRecurringClusterSignature(activeRecurring),
                })
              : t('puzzles.recurring.summary', {
                  loss: Math.round(topRecurring.avgWinLoss),
                })}
          </p>
        </section>
      )}

      {current ? (
        <PuzzleBoard
          key={current.id}
          puzzle={current}
          username={username}
          progressRecord={progress?.get(current.id)}
          initialAnswer={sessionAnswers.get(current.id)}
          answeredBox={sessionAnswers.has(current.id) ? progress?.get(current.id)?.box : undefined}
          now={now}
          canPrev={canPrev}
          canNext={canNext}
          session={session}
          pattern={patternOf(current.id, patterns)}
          onPracticePattern={(motif) => onFilter({ ...filter, motif })}
          onAnswered={onAnswered}
          onPrev={onPrev}
          onNext={onNext}
        />
      ) : (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 text-slate-300">
          <p>
            {set.analyzed === 0
              ? t('puzzles.empty.noAnalysis')
              : set.puzzles.length === 0
                ? t('puzzles.empty.noMistakes')
                : filtered === 0
                  ? t('puzzles.empty.filtered')
                  : t('puzzles.empty.done', { waiting: plan.waiting })}
          </p>
          <a
            href={routeHref({ name: 'games', username })}
            className="self-start text-emerald-400 hover:underline"
          >
            {t('puzzles.goToGames')}
          </a>
        </div>
      )}

      <p className="text-xs text-slate-500">
        {t('puzzles.scope', { analyzed: set.analyzed, games: set.games })}
      </p>
    </div>
  )
}

function Filters({
  filter,
  onChange,
  puzzles,
}: {
  filter: PuzzleFilter
  onChange: (filter: PuzzleFilter) => void
  puzzles: readonly Puzzle[]
}) {
  // Only motifs that occur (plus the selected one), with how many puzzles have each.
  const motifCounts = new Map<Motif, number>()
  for (const p of puzzles) {
    for (const m of p.motifs) motifCounts.set(m, (motifCounts.get(m) ?? 0) + 1)
  }
  const motifs = MOTIFS.filter((m) => motifCounts.has(m) || filter.motif === m)
  const chip = (active: boolean) =>
    `min-h-9 rounded-full border px-3 text-sm font-medium ${
      active
        ? 'border-emerald-500 bg-emerald-600/20 text-emerald-200'
        : 'border-slate-700 text-slate-400 hover:border-slate-500'
    }`
  return (
    <div className="flex min-w-0 flex-wrap gap-x-6 gap-y-3">
      <fieldset className="flex min-w-0 flex-wrap items-center gap-2">
        <legend className="sr-only">{t('puzzles.filter.phase')}</legend>
        <span className="text-sm text-slate-400">{t('puzzles.filter.phase')}</span>
        {PHASES.map((phase) => (
          <button
            key={phase}
            type="button"
            aria-pressed={filter.phase === phase}
            onClick={() => onChange({ ...filter, phase })}
            className={chip(filter.phase === phase)}
          >
            {phase === 'all' ? t('puzzles.filter.all') : t(`phase.${phase}`)}
          </button>
        ))}
      </fieldset>
      <fieldset className="flex min-w-0 flex-wrap items-center gap-2">
        <legend className="sr-only">{t('puzzles.filter.color')}</legend>
        <span className="text-sm text-slate-400">{t('puzzles.filter.color')}</span>
        {COLORS.map((color) => (
          <button
            key={color}
            type="button"
            aria-pressed={filter.color === color}
            onClick={() => onChange({ ...filter, color })}
            className={chip(filter.color === color)}
          >
            {color === 'all' ? t('puzzles.filter.all') : t(`color.${color}`)}
          </button>
        ))}
      </fieldset>
      {motifs.length > 0 && (
        <label className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-sm text-slate-400">
          {t('puzzles.filter.motif')}
          <select
            value={filter.motif}
            onChange={(e) =>
              onChange({ ...filter, motif: isMotif(e.target.value) ? e.target.value : 'all' })
            }
            className="min-h-9 min-w-0 max-w-full rounded-lg border border-slate-700 bg-slate-950 px-2 text-slate-100"
          >
            <option value="all">{t('puzzles.filter.all')}</option>
            {motifs.map((m) => (
              <option key={m} value={m}>
                {t(`motif.${m}`)} ({motifCounts.get(m) ?? 0})
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}

function PuzzleBoard({
  puzzle,
  username,
  progressRecord,
  initialAnswer,
  answeredBox,
  now,
  canPrev,
  canNext,
  session,
  pattern,
  onPracticePattern,
  onAnswered,
  onPrev,
  onNext,
}: {
  puzzle: Puzzle
  username: string
  progressRecord?: PuzzleProgress
  initialAnswer?: Answer
  /** Leitner box after the answer, once answered. */
  answeredBox: number | undefined
  now: number
  canPrev: boolean
  canNext: boolean
  session: { correct: number; total: number; streak: number }
  /** The repeating mistake this puzzle belongs to, if any. */
  pattern: ErrorPattern | null
  onPracticePattern: (motif: Motif) => void
  onAnswered: (puzzle: Puzzle, answer: Answer, correct: boolean, credited?: boolean) => void
  onPrev: () => void
  onNext: () => void
}) {
  const boardColors = useBoardColors()
  const [answer, setAnswer] = useState<Answer>(() => initialAnswer ?? { status: 'solving' })
  const [selected, setSelected] = useState<Square | null>(null)
  const [opponent, setOpponent] = useState<string | null>(null)
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0)
  // The first wrong try: the move bounces back and the user gets one more go.
  const [miss, setMiss] = useState<{ uci: string; san: string } | null>(null)
  const missMove = useMemo(
    () => (miss ? describeMove(puzzle.fen, miss.uci) : null),
    [miss, puzzle.fen],
  )
  const [reviewMode, setReviewMode] = useState<'mine' | 'best' | 'played'>(() =>
    initialAnswer?.status === 'done' && initialAnswer.result.correct && initialAnswer.uci
      ? 'mine'
      : 'best',
  )
  const [myStep, setMyStep] = useState(0)
  const [bestStep, setBestStep] = useState(0)
  const [refStep, setRefStep] = useState(0)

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

  useEffect(() => {
    void getGame(puzzle.gameId).then((game) => {
      if (game) setOpponent(opponentOf(game).username)
    })
  }, [puzzle.gameId])

  const opponentLastMove = useMemo(() => {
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
  // Motifs describe the game move's error, so they would give the answer away: show them after.
  const answered = answer.status === 'done'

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
        setReviewMode(result.correct ? 'mine' : 'best')
        setMyStep(result.correct ? 1 : 0)
        setBestStep(0)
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
    setReviewMode('best')
    setBestStep(0)
    onAnswered(puzzle, finalAnswer, false)
  }

  function onSquareClick(square: string, pieceType: string | undefined) {
    if (!canMove) return
    if (selected && targets.some((target) => target.to === square) && tryMove(selected, square)) {
      return
    }
    setSelected(pieceType?.startsWith(myPrefix) ? (square as Square) : null)
  }

  const done = answer.status === 'done' ? answer : null
  const wrong = done && !done.result.correct
  const hasAttempt = Boolean(done?.uci)
  const mySteps = useMemo(() => {
    if (!done?.uci) return []
    const line = done.result.attemptPvUci.length > 0 ? done.result.attemptPvUci : [done.uci]
    return buildLineSteps(puzzle.fen, line, 8)
  }, [done, puzzle.fen])
  // A wrong attempt is compared with the best line; otherwise the game move is.
  const attemptComparison = useMemo<LineComparison | null>(() => {
    if (!done?.uci || done.result.correct || done.uci === puzzle.played.uci) return null
    return compareLines({
      fen: puzzle.fen,
      color: puzzle.color,
      bestLine: puzzle.solutionPvUci.length > 0 ? puzzle.solutionPvUci : [puzzle.solution.uci],
      playedLine: done.result.attemptPvUci.length > 0 ? done.result.attemptPvUci : [done.uci],
    })
  }, [done, puzzle])
  const gameComparison = coaching?.comparison ?? null
  const solSteps = gameComparison?.best.steps ?? coaching?.best.solutionSteps ?? []
  const refSteps = gameComparison
    ? gameComparison.played.steps.slice(1)
    : (coaching?.played.refutationSteps ?? [])
  const [autoplay, setAutoplay] = useState<'mine' | 'best' | 'played' | null>(null)
  const evalCmp = useMemo(
    () =>
      done?.uci ? comparePuzzleEval(puzzle, done.result.attemptScore, done.result.exact) : null,
    [done, puzzle],
  )

  // Determine which board position, arrows and square highlights to show.
  let position: string
  let arrows: { startSquare: string; endSquare: string; color: string }[] = []
  const squareStyles: Record<string, CSSProperties> = {}

  if (done && reviewMode === 'played' && coaching) {
    if (refStep === 0) {
      position = coaching.played.move.fenAfter
      squareStyles[coaching.played.move.from] = LAST_MOVE_STYLE
      squareStyles[coaching.played.move.to] = LAST_MOVE_STYLE
      if (coaching.played.enemyReply) {
        arrows = [arrow(coaching.played.enemyReply.uci, ARROW_BAD)]
      }
    } else {
      const step = refSteps[Math.min(refStep, refSteps.length) - 1]
      position = step ? step.fenAfter : coaching.played.move.fenAfter
      if (step) {
        squareStyles[step.move.from] = LAST_MOVE_STYLE
        squareStyles[step.move.to] = LAST_MOVE_STYLE
      }
      const nextStep = refSteps[refStep]
      if (nextStep) {
        arrows = [arrow(nextStep.move.uci, ARROW_BAD)]
      }
    }
  } else if (done && reviewMode === 'mine' && hasAttempt && mySteps.length > 0) {
    if (myStep === 0) {
      position = puzzle.fen
      arrows = [
        ...(done.uci ? [arrow(done.uci, done.result.exact ? ARROW_GOOD : ARROW_MINE)] : []),
        ...(!done.result.exact ? [arrow(puzzle.solution.uci, ARROW_GOOD)] : []),
      ]
    } else {
      const step = mySteps[Math.min(myStep, mySteps.length) - 1]
      position = step ? step.fenAfter : done.fen
      if (step) {
        squareStyles[step.move.from] = LAST_MOVE_STYLE
        squareStyles[step.move.to] = LAST_MOVE_STYLE
      }
      const nextStep = mySteps[myStep]
      if (nextStep) {
        arrows = [arrow(nextStep.move.uci, done.result.exact ? ARROW_GOOD : ARROW_MINE)]
      }
    }
  } else if (done && reviewMode === 'best' && bestStep > 0 && solSteps.length > 0) {
    const step = solSteps[Math.min(bestStep, solSteps.length) - 1]
    position = step ? step.fenAfter : puzzle.fen
    if (step) {
      squareStyles[step.move.from] = LAST_MOVE_STYLE
      squareStyles[step.move.to] = LAST_MOVE_STYLE
    }
    const nextStep = solSteps[bestStep]
    if (nextStep) {
      arrows = [arrow(nextStep.move.uci, ARROW_GOOD)]
    }
  } else {
    position =
      answer.status === 'checking'
        ? answer.fen
        : done && done.result.correct && reviewMode !== 'best'
          ? done.fen
          : solving && !introDone && opponentLastMove
            ? opponentLastMove.fenBefore
            : puzzle.fen
    if (wrong) {
      arrows = [
        arrow(puzzle.solution.uci, ARROW_GOOD),
        ...(done.uci && done.uci !== puzzle.solution.uci ? [arrow(done.uci, ARROW_BAD)] : []),
      ]
    } else if (done && done.result.correct) {
      arrows = [
        arrow(puzzle.solution.uci, ARROW_GOOD),
        ...(done.uci && !done.result.exact ? [arrow(done.uci, ARROW_MINE)] : []),
      ]
    }
    if (solving && miss && !selected) {
      arrows = [arrow(miss.uci, ARROW_BAD)]
    }
    if (solving) {
      if (introDone && opponentLastMove) {
        squareStyles[opponentLastMove.from] = LAST_MOVE_STYLE
        squareStyles[opponentLastMove.to] = LAST_MOVE_STYLE
      }
      if (hintLevel >= 2 && coaching) {
        squareStyles[coaching.hintSquare] = HINT_STYLE
      }
      if (selected) {
        squareStyles[selected] = SELECTED_STYLE
        for (const target of targets) {
          squareStyles[target.to] = target.capture ? CAPTURE_TARGET_STYLE : TARGET_STYLE
        }
      }
    }
  }

  // Show the opponent's double attack while a line is on that move.
  const shownLine: { comparison: LineComparison; index: number } | null =
    done && reviewMode === 'played' && gameComparison
      ? { comparison: gameComparison, index: refStep }
      : done && reviewMode === 'mine' && attemptComparison && myStep > 0
        ? { comparison: attemptComparison, index: myStep - 1 }
        : null
  const shownAttack = shownLine?.comparison.playedDoubleAttack
  if (shownLine && shownAttack && shownAttack.index === shownLine.index) {
    arrows = [
      ...arrows,
      ...shownAttack.targets.map((target) => ({
        startSquare: shownAttack.move.to,
        endSquare: target.square,
        color: ARROW_THREAT,
      })),
    ]
    for (const target of shownAttack.targets) squareStyles[target.square] = THREAT_TARGET_STYLE
  }
  if (done && done.result.correct && reviewMode === 'mine' && myStep === 1 && done.uci) {
    squareStyles[done.uci.slice(2, 4)] = { backgroundColor: 'rgba(16, 185, 129, 0.45)' }
  }

  const balanceNow: number | null = !done
    ? null
    : reviewMode === 'best' && gameComparison
      ? bestStep === 0
        ? gameComparison.best.startBalance
        : (gameComparison.best.balances[bestStep - 1] ?? null)
      : reviewMode === 'played' && gameComparison
        ? (gameComparison.played.balances[refStep] ?? null)
        : reviewMode === 'mine' && attemptComparison
          ? myStep === 0
            ? attemptComparison.played.startBalance
            : (attemptComparison.played.balances[myStep - 1] ?? null)
          : null

  function stepMine(next: number) {
    const clamped = Math.max(0, Math.min(mySteps.length, next))
    if (clamped !== myStep && clamped > 0) {
      const s = mySteps[clamped - 1]
      if (s) playMoveSan(s.move.san)
    }
    setMyStep(clamped)
  }

  function stepSolution(next: number) {
    const clamped = Math.max(0, Math.min(solSteps.length, next))
    if (clamped !== bestStep && clamped > 0) {
      const s = solSteps[clamped - 1]
      if (s) playMoveSan(s.move.san)
    }
    setBestStep(clamped)
  }

  function stepRefutation(next: number) {
    const clamped = Math.max(0, Math.min(refSteps.length, next))
    if (clamped !== refStep) {
      if (clamped > 0) {
        const s = refSteps[clamped - 1]
        if (s) playMoveSan(s.move.san)
      } else if (coaching) {
        playMoveSan(coaching.played.move.san)
      }
    }
    setRefStep(clamped)
  }

  useEffect(() => {
    if (!autoplay) return
    const id = window.setTimeout(() => {
      if (autoplay === 'best') {
        if (bestStep < solSteps.length) stepSolution(bestStep + 1)
        else setAutoplay(null)
      } else if (autoplay === 'played') {
        if (refStep < refSteps.length) stepRefutation(refStep + 1)
        else setAutoplay(null)
      } else if (myStep < mySteps.length) {
        stepMine(myStep + 1)
      } else {
        setAutoplay(null)
      }
    }, AUTOPLAY_MS)
    return () => window.clearTimeout(id)
    // The step functions are recreated each render; the step values drive the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoplay, bestStep, refStep, myStep, solSteps.length, refSteps.length, mySteps.length])

  function watchLine(mode: 'mine' | 'best' | 'played') {
    setReviewMode(mode)
    if (mode === 'best') setBestStep(0)
    if (mode === 'mine') setMyStep(0)
    if (mode === 'played') {
      setRefStep(0)
      if (coaching) playMoveSan(coaching.played.move.san)
    }
    setAutoplay(mode)
  }

  const moveNumber = Math.ceil(puzzle.ply / 2)
  const goalReached = session.total >= SESSION_GOAL
  const progressPct = Math.min(100, (session.total / SESSION_GOAL) * 100)

  return (
    <div className="flex min-w-0 flex-col gap-4 xl:flex-row xl:items-start">
      <div className="flex w-full min-w-[min(100%,300px)] max-w-[560px] flex-col gap-2.5 self-center xl:max-w-[min(680px,calc(100dvh-170px))] xl:self-start">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2 text-xs">
          <button
            type="button"
            disabled={!canPrev}
            onClick={onPrev}
            className="min-h-8 rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 font-medium text-slate-200 transition-colors hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            ← {t('puzzles.prev')}
          </button>
          <button
            type="button"
            disabled={!canNext}
            onClick={onNext}
            className="min-h-8 rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 font-medium text-slate-200 transition-colors hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t('puzzles.nextShort')} →
          </button>
        </div>

        <div className="club-board-frame w-full">
          <div className="aspect-square w-full touch-none select-none overflow-hidden rounded-[6px]">
            <Chessboard
              options={{
                id: 'puzzle-board',
                position,
                boardOrientation: puzzle.color,
                allowDragging: canMove,
                canDragPiece: ({ piece }) => canMove && piece.pieceType.startsWith(myPrefix),
                onPieceDrag: ({ square }) => {
                  if (canMove && square) setSelected(square as Square)
                },
                onPieceDragCancel: () => setSelected(null),
                onPieceDrop: ({ sourceSquare, targetSquare }) => {
                  const moved = targetSquare ? tryMove(sourceSquare, targetSquare) : false
                  setSelected(null)
                  return moved
                },
                onSquareClick: ({ piece, square }) => onSquareClick(square, piece?.pieceType),
                arrows,
                allowDrawingArrows: false,
                squareStyles,
                animationDurationInMs: 150,
                ...boardColors,
              }}
            />
          </div>
        </div>

        {done && (
          <div className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-slate-800 bg-slate-900 p-3">
            <div className="flex flex-wrap gap-1.5">
              {hasAttempt && (
                <button
                  type="button"
                  aria-pressed={reviewMode === 'mine'}
                  onClick={() => {
                    setAutoplay(null)
                    setReviewMode('mine')
                    setMyStep(0)
                  }}
                  className={`min-h-9 flex-1 rounded-lg px-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                    reviewMode === 'mine'
                      ? 'bg-sky-600/25 text-sky-200 ring-1 ring-sky-500/70'
                      : 'bg-slate-950/60 text-slate-400 hover:text-slate-100'
                  }`}
                >
                  ♟ {t('puzzles.compare.mine')}
                </button>
              )}
              <button
                type="button"
                aria-pressed={reviewMode === 'best'}
                onClick={() => {
                  setAutoplay(null)
                  setReviewMode('best')
                  setBestStep(0)
                }}
                className={`min-h-9 flex-1 rounded-lg px-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                  reviewMode === 'best'
                    ? 'bg-emerald-600/25 text-emerald-200 ring-1 ring-emerald-500/70'
                    : 'bg-slate-950/60 text-slate-400 hover:text-slate-100'
                }`}
              >
                ✓ {t('puzzles.compare.best')}
              </button>
              {coaching && (
                <button
                  type="button"
                  aria-pressed={reviewMode === 'played'}
                  onClick={() => {
                    setAutoplay(null)
                    setReviewMode('played')
                    setRefStep(0)
                    playMoveSan(coaching.played.move.san)
                  }}
                  className={`min-h-9 flex-1 rounded-lg px-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                    reviewMode === 'played'
                      ? 'bg-rose-600/25 text-rose-200 ring-1 ring-rose-500/70'
                      : 'bg-slate-950/60 text-slate-400 hover:text-slate-100'
                  }`}
                >
                  ✕ {t('coach.viewPlayed')}
                </button>
              )}
            </div>

            {hasAttempt && evalCmp && (
              <details className="rounded-lg border border-slate-800/90 bg-slate-950/70 px-3 py-2 text-xs">
                <summary className="cursor-pointer font-medium text-slate-300 select-none">
                  {t('puzzles.engineDetails')}
                </summary>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-sky-300">
                      {t('puzzles.compare.mine')}:{' '}
                      <strong className="font-mono">{evalCmp.attemptEvalText}</strong>
                    </span>
                    <span className="text-emerald-300">
                      {t('puzzles.compare.best')}:{' '}
                      <strong className="font-mono">{evalCmp.bestEvalText}</strong>
                    </span>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono font-semibold ${
                      done.result.exact
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : done.result.correct
                          ? 'bg-sky-500/20 text-sky-200'
                          : 'bg-rose-500/20 text-rose-200'
                    }`}
                  >
                    {done.result.exact
                      ? t('puzzles.compare.exactDiff')
                      : evalCmp.pawnsDiff !== null
                        ? `${evalCmp.pawnsDiff >= 0 ? '+' : ''}${formatNumber(evalCmp.pawnsDiff, 1)} (${Math.round(evalCmp.winDiff)}%)`
                        : `${Math.round(evalCmp.winDiff)}%`}
                  </span>
                </div>
              </details>
            )}

            {balanceNow !== null && (
              <p className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                {t('puzzles.compare.material')}
                <span
                  className={`rounded-md px-2 py-0.5 font-semibold ${
                    balanceNow > 0
                      ? 'bg-emerald-500/15 text-emerald-200'
                      : balanceNow < 0
                        ? 'bg-rose-500/15 text-rose-200'
                        : 'bg-slate-700/60 text-slate-100'
                  }`}
                >
                  {formatBalance(balanceNow)}
                </span>
              </p>
            )}

            {reviewMode === 'mine' && mySteps.length > 0 && (
              <div className="flex flex-col gap-1.5 border-t border-slate-800 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 text-xs font-medium text-slate-300">
                    {t('puzzles.compare.watchMine')} (
                    {t('coach.step', { step: myStep, total: mySteps.length })})
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={myStep === 0}
                      onClick={() => {
                        setAutoplay(null)
                        stepMine(myStep - 1)
                      }}
                      className="min-h-8 rounded-md bg-slate-800 px-3 text-xs font-semibold hover:bg-slate-700 disabled:opacity-40"
                    >
                      ◀
                    </button>
                    <button
                      type="button"
                      disabled={myStep >= mySteps.length}
                      onClick={() => {
                        setAutoplay(null)
                        stepMine(myStep + 1)
                      }}
                      className="min-h-8 rounded-md bg-sky-600/85 px-3 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
                    >
                      ▶
                    </button>
                  </div>
                </div>
                {myStep === 0 ? (
                  <p className="text-xs text-slate-400">
                    {done.result.exact
                      ? t('puzzles.compare.arrowExact')
                      : t('puzzles.compare.arrowBoth')}
                  </p>
                ) : (
                  mySteps[myStep - 1] && (
                    <p className="break-words text-xs text-slate-300">
                      {myStep}. {formatMoveBadge(mySteps[myStep - 1]!.move)}{' '}
                      <span className="text-slate-400">
                        ({formatMoveAction(mySteps[myStep - 1]!.move)})
                      </span>
                    </p>
                  )
                )}
              </div>
            )}

            {reviewMode === 'best' && solSteps.length > 0 && (
              <div className="flex flex-col gap-1.5 border-t border-slate-800 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 text-xs font-medium text-slate-300">
                    {t('coach.watchBest')} (
                    {t('coach.step', { step: bestStep, total: solSteps.length })})
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={bestStep === 0}
                      onClick={() => {
                        setAutoplay(null)
                        stepSolution(bestStep - 1)
                      }}
                      className="min-h-8 rounded-md bg-slate-800 px-3 text-xs font-semibold hover:bg-slate-700 disabled:opacity-40"
                    >
                      ◀
                    </button>
                    <button
                      type="button"
                      disabled={bestStep >= solSteps.length}
                      onClick={() => {
                        setAutoplay(null)
                        stepSolution(bestStep + 1)
                      }}
                      className="min-h-8 rounded-md bg-emerald-600/85 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                    >
                      ▶
                    </button>
                  </div>
                </div>
                {bestStep > 0 && solSteps[bestStep - 1] && (
                  <p className="break-words text-xs text-slate-300">
                    {bestStep}. {formatMoveBadge(solSteps[bestStep - 1]!.move)}{' '}
                    <span className="text-slate-400">
                      ({formatMoveAction(solSteps[bestStep - 1]!.move)})
                    </span>
                  </p>
                )}
              </div>
            )}

            {reviewMode === 'played' && coaching && refSteps.length > 0 && (
              <div className="flex flex-col gap-1.5 border-t border-slate-800 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 text-xs font-medium text-slate-300">
                    {t('coach.watchLine')} (
                    {t('coach.step', { step: refStep, total: refSteps.length })})
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={refStep === 0}
                      onClick={() => {
                        setAutoplay(null)
                        stepRefutation(refStep - 1)
                      }}
                      className="min-h-8 rounded-md bg-slate-800 px-3 text-xs font-semibold hover:bg-slate-700 disabled:opacity-40"
                    >
                      ◀
                    </button>
                    <button
                      type="button"
                      disabled={refStep >= refSteps.length}
                      onClick={() => {
                        setAutoplay(null)
                        stepRefutation(refStep + 1)
                      }}
                      className="min-h-8 rounded-md bg-rose-600/80 px-3 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-40"
                    >
                      ▶
                    </button>
                  </div>
                </div>
                <p className="break-words text-xs text-slate-400">
                  {refStep === 0 && coaching.played.enemyReply
                    ? formatEnemyReply(coaching.played.enemyReply)
                    : refStep > 0 && refSteps[refStep - 1]
                      ? `${refStep}. ${formatMoveAction(refSteps[refStep - 1]!.move)}`
                      : null}
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      <aside className="flex min-w-0 flex-1 flex-col gap-3 text-sm xl:min-w-[360px] xl:max-w-[520px]">
        <div className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center justify-between gap-2 text-xs">
            <span className={`font-semibold ${goalReached ? 'text-amber-300' : 'text-slate-200'}`}>
              {session.total < SESSION_GOAL
                ? t('puzzles.sessionProgress', { done: session.total, goal: SESSION_GOAL })
                : session.total === SESSION_GOAL
                  ? t('puzzles.sessionGoalDone')
                  : `${t('puzzles.sessionGoalDone')} · ${t('puzzles.sessionCount', { count: session.total })}`}
            </span>
            {session.streak >= 2 && (
              <span className="shrink-0 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                🔥 {session.streak}
              </span>
            )}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                goalReached
                  ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
                  : 'bg-gradient-to-r from-emerald-500 to-emerald-400'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="flex min-w-0 items-start gap-2.5">
          <div
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full border border-amber-500/40 bg-amber-500/20 text-xl"
          >
            ♞
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-hidden rounded-2xl rounded-tl-sm border border-slate-700/70 bg-slate-800/70 p-3.5">
            <p className="min-w-0 break-words text-base font-bold text-white">
              {done ? t('puzzles.promptDone') : t('puzzles.prompt')}
            </p>
            <div className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-100">
              <span
                aria-hidden="true"
                className={`inline-block size-4 shrink-0 rounded-sm border border-slate-400 ${
                  puzzle.color === 'white' ? 'bg-slate-100' : 'bg-slate-950'
                }`}
              />
              <span className="min-w-0 break-words">
                {t('coach.turnYours', { color: t(`color.${puzzle.color}`) })}
              </span>
            </div>
            {opponentLastMove?.details && (
              <p className="min-w-0 break-words text-xs text-amber-200/90">
                {t('puzzles.lastMove', { move: formatMoveBadge(opponentLastMove.details) })}
              </p>
            )}
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 border-t border-slate-700/50 pt-2 text-[11px] text-slate-400/90">
              <p className="min-w-0 break-words">
                {t('puzzles.context', {
                  date: formatDate(puzzle.endTime),
                  opponent: opponent ?? '…',
                  move: moveNumber,
                })}{' '}
                · {t(`phase.${puzzle.phase}`)} ·{' '}
                <span className={MOVE_CLASS_TEXT[puzzle.moveClass]}>
                  {t(`moveClass.${puzzle.moveClass}`)}
                </span>
              </p>
              <span className="rounded-full border border-slate-700/80 bg-slate-900/80 px-2 py-0.5 font-mono text-[10px] text-amber-200/80">
                {!progressRecord
                  ? t('puzzles.sr.badgeFresh')
                  : progressRecord.dueAt <= now
                    ? t('puzzles.sr.badgeDue')
                    : t('puzzles.sr.badgeInterval', { days: intervalDays(progressRecord.box) })}
              </span>
            </div>
            {answered && <MotifChips motifs={puzzle.motifs} />}
          </div>
        </div>

        {solving && miss && (
          <div
            role="status"
            className="flex min-w-0 flex-col gap-1 rounded-xl border border-rose-700/60 border-l-4 border-l-rose-400 bg-rose-950/30 p-3"
          >
            <p className="break-words font-semibold text-rose-200">
              {t('puzzles.retry.title', {
                move: missMove ? formatMoveBadge(missMove) : miss.san,
              })}
            </p>
            <p className="text-sm text-slate-300">{t('puzzles.retry.body')}</p>
          </div>
        )}

        {solving && hintLevel >= 1 && coaching && (
          <div className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-sky-700/60 bg-sky-950/30 p-3 text-sm">
            <p className="font-semibold text-sky-300">💡 {t('coach.howToThink')}</p>
            <p className="break-words text-slate-200">{formatCoachTip(coaching)}</p>
            {hintLevel >= 2 && (
              <p className="text-xs font-medium text-sky-300">{t('coach.hintPieceMsg')}</p>
            )}
          </div>
        )}

        {answered && pattern && <RepeatCard pattern={pattern} onPractice={onPracticePattern} />}

        <Feedback
          puzzle={puzzle}
          coaching={coaching}
          answer={answer}
          box={answeredBox}
          comparison={attemptComparison ?? gameComparison}
          comparesAttempt={attemptComparison !== null}
          onWatch={watchLine}
        />

        <div className="flex flex-wrap gap-2">
          {(done || answer.status === 'error') && (
            <button
              type="button"
              disabled={!canNext}
              onClick={onNext}
              className="min-h-12 w-full rounded-xl bg-emerald-600 px-4 text-base font-bold text-white shadow-lg shadow-emerald-950/40 transition-colors hover:bg-emerald-500 disabled:opacity-40 sm:w-auto sm:flex-1"
            >
              {t('puzzles.next')} →
            </button>
          )}
          {solving && coaching && hintLevel < 2 && (
            <button
              type="button"
              onClick={() => setHintLevel((h) => (h === 0 ? 1 : 2))}
              className="min-h-11 rounded-lg border border-sky-600/70 bg-sky-950/30 px-4 font-medium text-sky-200 transition-colors hover:border-sky-400"
            >
              💡 {hintLevel === 0 ? t('coach.hint') : t('coach.hintPiece')}
            </button>
          )}
          {solving && (
            <button
              type="button"
              onClick={onReveal}
              className="min-h-11 rounded-lg border border-slate-600 px-4 font-medium hover:border-slate-400"
            >
              {t('puzzles.reveal')}
            </button>
          )}
          {canPrev && (
            <button
              type="button"
              onClick={onPrev}
              className="min-h-11 rounded-lg border border-slate-700 px-4 font-medium text-slate-200 hover:border-slate-500"
            >
              ← {t('puzzles.prev')}
            </button>
          )}
          {done && (
            <a
              href={routeHref({ name: 'game', username, id: puzzle.gameId, ply: puzzle.ply })}
              className="grid min-h-11 place-items-center rounded-lg border border-slate-700 px-4 text-slate-200 hover:border-slate-500"
            >
              {t('puzzles.viewGame')}
            </a>
          )}
        </div>
      </aside>
    </div>
  )
}

function Feedback({
  puzzle,
  coaching,
  answer,
  box,
  comparison,
  comparesAttempt,
  onWatch,
}: {
  puzzle: Puzzle
  coaching: MistakeCoaching | null
  answer: Answer
  box: number | undefined
  /** Best line vs the wrong attempt (or vs the game move). */
  comparison: LineComparison | null
  comparesAttempt: boolean
  onWatch: (mode: 'mine' | 'best' | 'played') => void
}) {
  if (answer.status === 'solving') return null
  if (answer.status === 'checking') {
    return (
      <p className="text-slate-300" role="status">
        {t('puzzles.checking')}
      </p>
    )
  }
  if (answer.status === 'error') {
    return (
      <p className="text-rose-400" role="alert">
        {t('puzzles.error', { message: answer.message })}
      </p>
    )
  }

  const { result, san, uci } = answer
  const attemptedMove = uci ? describeMove(puzzle.fen, uci) : null
  const attemptBadge = attemptedMove ? formatMoveBadge(attemptedMove) : (san ?? '')
  const bestBadge = coaching ? formatMoveBadge(coaching.best.move) : puzzle.solution.san
  const compareText = comparison ? formatLineComparison(comparison) : null
  const subjectMove = comparison?.played.steps[0]?.move ?? null
  const winChance = t('viewer.analysis.winChance', {
    color: t(`color.${puzzle.color}`),
    before: Math.round(puzzle.winBefore),
    after: Math.round(puzzle.winAfter),
  })

  return (
    <div role="status" className="flex min-w-0 flex-col gap-3">
      <div
        className={`flex min-w-0 flex-col gap-2 rounded-2xl border border-t-[3px] p-4 ${
          result.correct
            ? 'animate-puzzle-pop border-emerald-700/70 border-t-emerald-400 bg-emerald-950/35'
            : 'border-rose-800/70 border-t-rose-400 bg-rose-950/30'
        }`}
      >
        {result.correct ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span
              aria-hidden="true"
              className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-500 text-base font-bold text-slate-950"
            >
              ✓
            </span>
            <p className="min-w-0 flex-1 break-words text-lg font-bold text-emerald-300">
              {result.exact
                ? t('puzzles.correct', { move: attemptBadge })
                : t('puzzles.correctAlt', { move: attemptBadge, best: bestBadge })}
            </p>
            {answer.retried && (
              <p className="w-full text-sm text-emerald-200/80">{t('puzzles.retry.solved')}</p>
            )}
            {san && (
              <span className="shrink-0 rounded-md bg-slate-950/60 px-2 py-0.5 font-mono text-xs text-slate-400">
                {san}
              </span>
            )}
          </div>
        ) : (
          <div className="flex min-w-0 flex-col gap-1.5">
            <p className="min-w-0 break-words text-lg font-bold text-rose-300">
              {san ? t('puzzles.wrong', { move: attemptBadge }) : t('puzzles.revealed')}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-sm font-bold text-emerald-200">
                ✓ {bestBadge}
              </span>
              <span className="font-mono text-xs text-slate-400">({puzzle.solution.san})</span>
            </div>
          </div>
        )}
        {coaching && (
          <p className="break-words border-t border-slate-800/80 pt-2 text-[15px] leading-relaxed text-slate-100">
            {formatBestReason(
              coaching.best.move,
              coaching.best.reason,
              undefined,
              coaching.best.pvOutcome,
            )}
          </p>
        )}
      </div>

      {compareText && compareText.reasons.length > 0 && subjectMove && (
        <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-slate-800 border-t-[3px] border-t-sky-400 bg-slate-900/95 p-4">
          <p className="font-mono text-xs font-bold tracking-wider text-sky-300 uppercase">
            ⚖ {t('puzzles.compare.title')}
          </p>
          <div className="grid min-w-0 gap-2 sm:grid-cols-2">
            <LineCard
              tone="good"
              label={t('puzzles.compare.bestLine')}
              move={bestBadge}
              result={compareText.bestResult}
              onWatch={() => onWatch('best')}
            />
            <LineCard
              tone="bad"
              label={
                comparesAttempt ? t('puzzles.compare.yourLine') : t('puzzles.compare.gameLine')
              }
              move={formatMoveBadge(subjectMove)}
              result={compareText.playedResult}
              onWatch={() => onWatch(comparesAttempt ? 'mine' : 'played')}
            />
          </div>
          <ol className="flex min-w-0 flex-col gap-2">
            {compareText.reasons.map((reason, i) => (
              <li
                key={i}
                className="flex min-w-0 gap-2.5 text-[15px] leading-relaxed text-slate-100"
              >
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-sky-500/20 text-[11px] font-bold text-sky-200">
                  {i + 1}
                </span>
                <span className="min-w-0 break-words">{reason}</span>
              </li>
            ))}
          </ol>
          {!comparesAttempt && <p className="text-xs text-slate-400">{winChance}</p>}
        </div>
      )}

      {coaching ? (
        <>
          {(comparesAttempt || !compareText || compareText.reasons.length === 0) && (
            <div className="flex min-w-0 flex-col gap-1.5 rounded-2xl border border-slate-800 border-t-[3px] border-t-rose-400 bg-slate-900/95 p-4">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-xs font-bold tracking-wider text-rose-300 uppercase">
                  ✕ {t('coach.whyBad')}
                </p>
                <span className="max-w-full rounded-md bg-rose-500/15 px-2 py-0.5 text-xs font-semibold text-rose-200">
                  {formatMoveBadge(coaching.played.move)}
                </span>
              </div>
              <p className="break-words text-[15px] leading-relaxed text-slate-200">
                {formatPlayedReason(coaching)}
              </p>
              <p className="text-xs text-slate-400">{winChance}</p>
            </div>
          )}

          <details className="rounded-2xl border border-slate-800 border-t-[3px] border-t-amber-400 bg-amber-950/20 p-4">
            <summary className="cursor-pointer font-mono text-xs font-bold tracking-wider text-amber-300 uppercase select-none">
              💡 {t('coach.howToThink')}
            </summary>
            <p className="mt-2 break-words text-[15px] leading-relaxed text-slate-100">
              {formatCoachTip(coaching)}
            </p>
          </details>
        </>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-3">
          <p className="text-slate-300">{t('puzzles.gameMove', { move: puzzle.played.san })}</p>
          {puzzle.refutation.length > 0 && (
            <p className="text-slate-400">
              {t('puzzles.refutation', { line: puzzle.refutation.join(' ') })}
            </p>
          )}
        </div>
      )}

      {box !== undefined && (
        <p className="text-xs text-slate-500">
          {t('puzzles.nextDue', { days: intervalDays(box) })}
        </p>
      )}
    </div>
  )
}

function LineCard({
  tone,
  label,
  move,
  result,
  onWatch,
}: {
  tone: 'good' | 'bad'
  label: string
  move: string
  result: string
  onWatch: () => void
}) {
  const good = tone === 'good'
  return (
    <div
      className={`flex min-w-0 flex-col gap-1.5 rounded-xl border p-3 ${
        good ? 'border-emerald-700/60 bg-emerald-950/30' : 'border-rose-800/60 bg-rose-950/25'
      }`}
    >
      <p className={`text-xs font-semibold ${good ? 'text-emerald-300' : 'text-rose-300'}`}>
        {good ? '✓' : '✕'} {label}
      </p>
      <p className="break-words text-base font-bold text-white">{move}</p>
      <p className="text-xs text-slate-300">
        {t('puzzles.compare.end')} <strong className="text-slate-100">{result}</strong>
      </p>
      <button
        type="button"
        onClick={onWatch}
        className={`mt-1 min-h-9 rounded-lg px-3 text-sm font-semibold text-white transition-colors ${
          good ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600/90 hover:bg-rose-500'
        }`}
      >
        ▶ {t('puzzles.compare.watch')}
      </button>
    </div>
  )
}

function arrow(uci: string, color: string) {
  return { startSquare: uci.slice(0, 2), endSquare: uci.slice(2, 4), color }
}

function RepeatCard({
  pattern,
  onPractice,
}: {
  pattern: ErrorPattern
  onPractice: (motif: Motif) => void
}) {
  const text = formatErrorPattern(pattern)
  const motif = pattern.signature.motif
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-2xl border border-violet-500/40 border-l-[3px] border-l-violet-400 bg-violet-950/30 p-4">
      <p className="flex items-center gap-2 text-base font-bold text-violet-200">
        <span aria-hidden="true">🔁</span>
        {text.title}
      </p>
      <p className="break-words text-[15px] leading-relaxed text-slate-100">{text.detail}</p>
      {text.note && <p className="text-xs text-violet-200/80">{text.note}</p>}
      {motif && (
        <button
          type="button"
          onClick={() => onPractice(motif)}
          className="mt-1 self-start rounded-lg border border-violet-400/50 bg-violet-500/15 px-3 py-1.5 text-xs font-semibold text-violet-100 transition-colors hover:bg-violet-500/25"
        >
          {t('puzzles.pattern.practice')} →
        </button>
      )}
    </div>
  )
}
