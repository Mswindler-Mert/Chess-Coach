import { Chess, type Square } from 'chess.js'
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'
import { describeMove } from '../../core/analysis/explainMove'
import { normalizeUsername } from '../../core/api/username'
import { intervalDays, recordAttempt, type PuzzleProgress } from '../../core/training/leitner'
import {
  applyUciMove,
  checkMateMove,
  findMateInOne,
  formatSolutionSan,
  hintSquareForStep,
  MATE_PUZZLES,
  mateProgressId,
  patternMeta,
  pickOpponentReply,
  planMateQueue,
  sideToMove,
  summarizeByPattern,
  type MatePatternId,
  type MatePuzzle,
} from '../../core/training/matePatterns'
import { recordActivity } from '../../db/daily'
import { listPuzzleProgress, savePuzzleProgress } from '../../db/puzzles'
import { t } from '../../i18n'
import { formatMoveBadge } from '../moveText'
import { routeHref } from '../router'
import { playMoveSan, playSound } from '../sound'
import { useBoardColors } from '../theme'

const SELECTED_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.55)' }
const LAST_MOVE_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.4)' }
const HINT_STYLE: CSSProperties = { boxShadow: 'inset 0 0 0 4px rgba(56, 189, 248, 0.95)' }
const TARGET_STYLE: CSSProperties = {
  background: 'radial-gradient(circle, rgba(15, 23, 42, 0.35) 22%, transparent 24%)',
}
const ARROW_GOOD = 'rgba(16, 185, 129, 0.92)'
const ARROW_BAD = 'rgba(244, 63, 94, 0.85)'

type BoardStatus = 'solving' | 'opponent' | 'correct' | 'wrong' | 'revealed'

interface MoveFeedback {
  uci: string | null
  san: string | null
  badge: string | null
  exact: boolean
  step: 0 | 2
}

export function MatesPage({ username: rawUsername }: { username: string }) {
  const username = normalizeUsername(rawUsername)
  if (!username) return <p className="text-rose-400">{t('home.username.invalid')}</p>
  return <MatesTrainer key={username} username={username} />
}

function MatesTrainer({ username }: { username: string }) {
  const [now] = useState(() => Date.now())
  const [progress, setProgress] = useState<Map<string, PuzzleProgress> | null>(null)
  const [pattern, setPattern] = useState<MatePatternId | 'all'>('all')
  const [activeId, setActiveId] = useState<string | null>(null)
  const [practiceMode, setPracticeMode] = useState(false)
  const [practiceIndex, setPracticeIndex] = useState(0)
  const [session, setSession] = useState({ correct: 0, total: 0 })

  useEffect(() => {
    let cancelled = false
    void listPuzzleProgress(username).then((saved) => {
      if (!cancelled) setProgress(saved)
    })
    return () => {
      cancelled = true
    }
  }, [username])

  const patternCounts = useMemo(
    () => (progress ? summarizeByPattern(MATE_PUZZLES, progress) : []),
    [progress],
  )
  const totalSolved = useMemo(
    () => patternCounts.reduce((sum, item) => sum + item.solved, 0),
    [patternCounts],
  )
  const patternList = useMemo(
    () => (pattern === 'all' ? MATE_PUZZLES : MATE_PUZZLES.filter((p) => p.pattern === pattern)),
    [pattern],
  )
  const plan = useMemo(
    () => (progress ? planMateQueue(MATE_PUZZLES, pattern, progress, now) : null),
    [progress, pattern, now],
  )

  const current: MatePuzzle | null = practiceMode
    ? (patternList[practiceIndex % Math.max(1, patternList.length)] ?? null)
    : ((activeId ? patternList.find((p) => p.id === activeId) : null) ?? plan?.queue[0] ?? null)

  function onSelectPattern(next: MatePatternId | 'all') {
    setPattern(next)
    setActiveId(null)
    setPracticeMode(false)
    setPracticeIndex(0)
  }

  function onFinish(puzzle: MatePuzzle, correct: boolean) {
    playSound(correct ? 'correct' : 'wrong')
    void recordActivity()
    if (!practiceMode) setActiveId(puzzle.id)
    setSession((s) => ({ correct: s.correct + (correct ? 1 : 0), total: s.total + 1 }))
    const pid = mateProgressId(puzzle.id)
    const prev = progress?.get(pid)
    const next = recordAttempt(prev, { puzzleId: pid, username }, correct, Date.now())
    setProgress((map) => new Map(map).set(pid, next))
    void savePuzzleProgress(next)
  }

  function onNext() {
    if (practiceMode) {
      setPracticeIndex((i) => i + 1)
    } else {
      setActiveId(null)
    }
  }

  const back = (
    <a
      href={routeHref({ name: 'games', username })}
      className="self-start text-sm text-emerald-400 hover:underline"
    >
      ← {t('nav.backToGames')}
    </a>
  )

  if (!progress || !plan) {
    return (
      <div className="flex min-w-0 flex-col gap-3">
        {back}
        <p className="text-slate-400">{t('mates.loading')}</p>
      </div>
    )
  }

  const selectedMeta = pattern !== 'all' ? patternMeta(pattern) : null

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {back}
      <header className="flex min-w-0 flex-col gap-1.5">
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="min-w-0 break-words text-2xl font-bold">{t('mates.title')}</h1>
            <p className="min-w-0 break-words text-sm text-slate-400">
              {practiceMode
                ? t('mates.practiceMode')
                : t('puzzles.queue', { due: plan.due, fresh: plan.fresh })}
              {session.total > 0 && ` · ${t('puzzles.session', session)}`}
            </p>
          </div>
          <span className="shrink-0 rounded-full border border-lime-500/40 bg-lime-500/15 px-3 py-1 font-mono text-xs font-semibold text-lime-200 tabular-nums">
            {t('mates.solvedTotal', { solved: totalSolved, total: MATE_PUZZLES.length })}
          </span>
        </div>
        <p className="text-sm text-slate-400">{t('mates.intro')}</p>
      </header>

      {/* Pattern selector chips with solved/total */}
      <div
        role="group"
        aria-label={t('mates.title')}
        className="flex min-w-0 flex-wrap items-center gap-2"
      >
        <button
          type="button"
          aria-pressed={pattern === 'all'}
          onClick={() => onSelectPattern('all')}
          className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-sm font-medium transition-colors ${
            pattern === 'all'
              ? 'border-lime-500 bg-lime-500/18 text-lime-100'
              : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500 hover:text-white'
          }`}
        >
          <span>{t('mates.allPatterns')}</span>
          <span
            className={`font-mono text-xs tabular-nums ${
              pattern === 'all' ? 'text-lime-200' : 'text-slate-400'
            }`}
          >
            {totalSolved}/{MATE_PUZZLES.length}
          </span>
        </button>
        {patternCounts.map(({ id, solved, total }) => {
          const meta = patternMeta(id)
          const active = pattern === id
          const done = total > 0 && solved >= total
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectPattern(id)}
              className={`inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-sm font-medium transition-colors ${
                active
                  ? 'border-lime-500 bg-lime-500/18 text-lime-100'
                  : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500 hover:text-white'
              }`}
            >
              <span>
                {done ? '✓ ' : ''}
                {t(meta.titleKey)}
              </span>
              <span
                className={`font-mono text-xs tabular-nums ${
                  active ? 'text-lime-200' : done ? 'text-emerald-400' : 'text-slate-400'
                }`}
              >
                {solved}/{total}
              </span>
            </button>
          )
        })}
      </div>

      {selectedMeta && (
        <div className="rounded-xl border border-lime-500/30 bg-lime-950/20 px-4 py-2.5 text-sm text-slate-200">
          <span className="font-semibold text-lime-300">{t('mates.recognize')}: </span>
          {t(selectedMeta.descKey)}
        </div>
      )}

      {current ? (
        <MateBoard
          key={`${current.id}:${practiceMode ? practiceIndex : 'queue'}`}
          puzzle={current}
          progressRecord={progress.get(mateProgressId(current.id))}
          answeredBox={
            activeId === current.id ? progress.get(mateProgressId(current.id))?.box : undefined
          }
          now={now}
          onFinish={onFinish}
          onNext={onNext}
        />
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 text-slate-300">
          <p>{t('mates.empty.done', { waiting: plan.waiting })}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setPracticeMode(true)
                setPracticeIndex(0)
              }}
              className="min-h-10 rounded-xl bg-lime-600 px-4 text-sm font-semibold text-slate-950 transition-colors hover:bg-lime-500"
            >
              {t('mates.practiceAgain')}
            </button>
            {pattern !== 'all' && (
              <button
                type="button"
                onClick={() => onSelectPattern('all')}
                className="min-h-10 rounded-xl border border-slate-700 px-4 text-sm font-medium text-slate-200 hover:border-slate-500"
              >
                {t('mates.allPatterns')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function MateBoard({
  puzzle,
  progressRecord,
  answeredBox,
  now,
  onFinish,
  onNext,
}: {
  puzzle: MatePuzzle
  progressRecord?: PuzzleProgress
  answeredBox: number | undefined
  now: number
  onFinish: (puzzle: MatePuzzle, correct: boolean) => void
  onNext: () => void
}) {
  const boardColors = useBoardColors()
  const [currentFen, setCurrentFen] = useState(puzzle.fen)
  const [stepIndex, setStepIndex] = useState<0 | 2>(0)
  const [status, setStatus] = useState<BoardStatus>('solving')
  const [selected, setSelected] = useState<Square | null>(null)
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0)
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null)
  const [feedback, setFeedback] = useState<MoveFeedback | null>(null)
  const [recorded, setRecorded] = useState(false)

  const userColor = useMemo(() => sideToMove(puzzle.fen), [puzzle.fen])
  const myPrefix = userColor === 'white' ? 'w' : 'b'
  const interactive = status === 'solving'
  const finished = status === 'correct' || status === 'wrong' || status === 'revealed'
  const meta = patternMeta(puzzle.pattern)

  useEffect(() => {
    if (status !== 'opponent') return
    const timer = window.setTimeout(() => {
      const reply = pickOpponentReply(currentFen, puzzle.solution[1])
      if (!reply) {
        setStatus('solving')
        return
      }
      playMoveSan(reply.san)
      setCurrentFen(reply.fenAfter)
      setLastMove({ from: reply.from, to: reply.to })
      setStepIndex(2)
      setHintLevel(0)
      setStatus('solving')
    }, 380)
    return () => window.clearTimeout(timer)
  }, [status, currentFen, puzzle.solution])

  const targets = useMemo(() => {
    if (!selected || !interactive) return []
    return new Chess(currentFen).moves({ square: selected, verbose: true }).map((m) => m.to)
  }, [currentFen, selected, interactive])

  const hintSquare = useMemo(
    () => (hintLevel >= 2 && interactive ? hintSquareForStep(puzzle, currentFen, stepIndex) : null),
    [hintLevel, interactive, puzzle, currentFen, stepIndex],
  )

  const solutionSan = useMemo(() => formatSolutionSan(puzzle), [puzzle])

  const bestUciForStep = useMemo(() => {
    const expected = puzzle.solution[stepIndex]
    if (expected && applyUciMove(currentFen, expected)) return expected
    return findMateInOne(currentFen)
  }, [puzzle.solution, stepIndex, currentFen])

  function recordOnce(correct: boolean) {
    if (recorded) return
    setRecorded(true)
    onFinish(puzzle, correct)
  }

  function tryMove(from: string, to: string): boolean {
    if (!interactive) return false
    const chess = new Chess(currentFen)
    let move
    try {
      move = chess.move({ from, to, promotion: 'q' })
    } catch {
      return false
    }
    const res = checkMateMove(puzzle, currentFen, stepIndex, move.lan)
    if (res.status === 'illegal') return false

    const details = describeMove(currentFen, move.lan)
    const badge = details ? formatMoveBadge(details) : res.san
    setSelected(null)

    if (res.status === 'mate') {
      playMoveSan(res.san)
      setCurrentFen(res.fenAfter)
      setLastMove({ from: move.from, to: move.to })
      setFeedback({ uci: res.uci, san: res.san, badge, exact: res.exact, step: stepIndex })
      setStatus('correct')
      recordOnce(true)
      return true
    }

    if (res.status === 'continue') {
      playMoveSan(res.san)
      setCurrentFen(res.fenAfter)
      setLastMove({ from: move.from, to: move.to })
      setStatus('opponent')
      return true
    }

    setFeedback({ uci: res.uci, san: res.san, badge, exact: false, step: stepIndex })
    setStatus('wrong')
    recordOnce(false)
    return false
  }

  function onSquareClick(square: string, pieceType: string | undefined) {
    if (!interactive) return
    if (selected && targets.includes(square as Square)) {
      tryMove(selected, square)
      return
    }
    setSelected(pieceType?.startsWith(myPrefix) ? (square as Square) : null)
  }

  function onReveal() {
    setSelected(null)
    setFeedback({ uci: null, san: null, badge: null, exact: false, step: stepIndex })
    setStatus('revealed')
    recordOnce(false)
  }

  function onRetry() {
    setCurrentFen(puzzle.fen)
    setStepIndex(0)
    setStatus('solving')
    setSelected(null)
    setHintLevel(0)
    setLastMove(null)
    setFeedback(null)
  }

  const squareStyles: Record<string, CSSProperties> = {}
  if (lastMove && status !== 'wrong' && status !== 'revealed') {
    squareStyles[lastMove.from] = LAST_MOVE_STYLE
    squareStyles[lastMove.to] = LAST_MOVE_STYLE
  }
  if (interactive) {
    if (hintSquare) squareStyles[hintSquare] = HINT_STYLE
    if (selected) {
      squareStyles[selected] = SELECTED_STYLE
      for (const square of targets) squareStyles[square] = TARGET_STYLE
    }
  }

  const arrows: { startSquare: string; endSquare: string; color: string }[] = []
  if ((status === 'wrong' || status === 'revealed') && bestUciForStep) {
    arrows.push(arrow(bestUciForStep, ARROW_GOOD))
    if (status === 'wrong' && feedback?.uci && feedback.uci !== bestUciForStep) {
      arrows.push(arrow(feedback.uci, ARROW_BAD))
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-start">
      <div className="flex w-full max-w-[560px] min-w-0 lg:max-w-[min(560px,max(320px,calc(100dvh-300px)))] flex-col gap-2.5 self-center lg:self-start">
        <div className="club-board-frame w-full">
          <div className="aspect-square w-full touch-none select-none overflow-hidden rounded-[6px]">
            <Chessboard
              options={{
                id: 'mates-board',
                position: currentFen,
                boardOrientation: userColor,
                allowDragging: interactive,
                canDragPiece: ({ piece }) => interactive && piece.pieceType.startsWith(myPrefix),
                onPieceDrop: ({ sourceSquare, targetSquare }) =>
                  targetSquare ? tryMove(sourceSquare, targetSquare) : false,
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
      </div>

      <aside className="flex min-w-0 flex-1 flex-col gap-3 text-sm">
        <div className="flex min-w-0 flex-col gap-2 overflow-hidden rounded-xl border border-slate-800 bg-slate-900 p-3.5">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <p className="min-w-0 break-words text-base font-semibold text-white">
              {status === 'opponent'
                ? t('mates.replying')
                : stepIndex === 2
                  ? t('mates.promptStep2')
                  : t('mates.prompt')}
            </p>
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="rounded-full border border-lime-500/50 bg-lime-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-lime-200">
                {t('mates.mateIn', { count: puzzle.mateIn })}
              </span>
              <span className="max-w-full rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-200">
                {!progressRecord
                  ? t('puzzles.sr.badgeFresh')
                  : progressRecord.dueAt <= now
                    ? t('puzzles.sr.badgeDue')
                    : t('puzzles.sr.badgeInterval', { days: intervalDays(progressRecord.box) })}
              </span>
              <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-xs font-medium text-slate-200">
                <span
                  aria-hidden="true"
                  className={`inline-block size-2.5 shrink-0 rounded-sm border border-slate-400 ${
                    userColor === 'white' ? 'bg-slate-100' : 'bg-slate-950'
                  }`}
                />
                <span className="truncate">
                  {t('coach.turnYours', { color: t(`color.${userColor}`) })}
                </span>
              </span>
            </div>
          </div>

          <p className="text-xs text-slate-400">
            <span className="font-semibold text-slate-200">{t(meta.titleKey)}:</span>{' '}
            {t(meta.descKey)}
          </p>
        </div>

        {interactive && hintLevel >= 1 && (
          <div className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-sky-700/60 bg-sky-950/30 p-3 text-sm">
            <p className="font-semibold text-sky-300">💡 {t('coach.hint')}</p>
            <p className="break-words text-slate-200">{t(puzzle.hintKey)}</p>
            {hintLevel >= 2 && (
              <p className="text-xs font-medium text-sky-300">{t('coach.hintPieceMsg')}</p>
            )}
          </div>
        )}

        {finished && feedback && (
          <div
            role="status"
            className={`flex min-w-0 flex-col gap-2 rounded-2xl border border-t-[3px] p-4 ${
              status === 'correct'
                ? 'border-emerald-700/70 border-t-emerald-400 bg-emerald-950/35'
                : 'border-rose-800/70 border-t-rose-400 bg-rose-950/30'
            }`}
          >
            {status === 'correct' ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <p className="min-w-0 break-words text-lg font-bold text-emerald-300">
                  {feedback.exact
                    ? t('mates.correct', { move: feedback.badge ?? feedback.san ?? '' })
                    : t('mates.correctAlt', { move: feedback.badge ?? feedback.san ?? '' })}
                </p>
                {feedback.san && (
                  <span className="shrink-0 rounded-md bg-slate-950/60 px-2 py-0.5 font-mono text-xs text-slate-400">
                    {feedback.san}
                  </span>
                )}
              </div>
            ) : (
              <div className="flex min-w-0 flex-col gap-1.5">
                <p className="min-w-0 break-words text-lg font-bold text-rose-300">
                  {status === 'revealed'
                    ? t('puzzles.revealed')
                    : puzzle.mateIn === 2 && feedback.step === 0
                      ? t('mates.wrongStep1', { move: feedback.badge ?? feedback.san ?? '' })
                      : t('mates.wrong', { move: feedback.badge ?? feedback.san ?? '' })}
                </p>
                <p className="font-mono text-sm font-semibold text-emerald-200">
                  {t('mates.solutionLine', { line: solutionSan.join(' ') })}
                </p>
              </div>
            )}

            {answeredBox !== undefined && (
              <p className="text-xs text-slate-400">
                {t('puzzles.nextDue', { days: intervalDays(answeredBox) })}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {interactive && hintLevel < 2 && (
            <button
              type="button"
              onClick={() => setHintLevel((h) => (h === 0 ? 1 : 2))}
              className="min-h-11 rounded-lg border border-sky-600/70 bg-sky-950/30 px-4 font-medium text-sky-200 transition-colors hover:border-sky-400"
            >
              💡 {hintLevel === 0 ? t('coach.hint') : t('coach.hintPiece')}
            </button>
          )}
          {interactive && (
            <button
              type="button"
              onClick={onReveal}
              className="min-h-11 rounded-lg border border-slate-600 px-4 font-medium hover:border-slate-400"
            >
              {t('puzzles.reveal')}
            </button>
          )}
          {(status === 'wrong' || status === 'revealed') && (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-11 rounded-lg border border-slate-700 px-4 font-medium text-slate-200 hover:border-slate-500"
            >
              ↺ {t('mates.retry')}
            </button>
          )}
          {finished && (
            <button
              type="button"
              onClick={onNext}
              className="min-h-11 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500"
            >
              {t('mates.next')} →
            </button>
          )}
        </div>
      </aside>
    </div>
  )
}

function arrow(uci: string, color: string) {
  return { startSquare: uci.slice(0, 2), endSquare: uci.slice(2, 4), color }
}
