import { Chess, type Square } from 'chess.js'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { Board } from '../Board'
import { sideToMove } from '../../core/analysis/analyzeGame'
import { formatScore } from '../../core/analysis/display'
import { describeMove, type MoveDetails } from '../../core/analysis/explainMove'
import type { Score } from '../../core/analysis/types'
import { flipScore } from '../../core/analysis/winPercent'
import { normalizeUsername } from '../../core/api/username'
import {
  explainEndgameHint,
  explainEndgameMoveFeedback,
  type EndgameHintExplanation,
} from '../../core/endgames/coach'
import { CURRICULUM, type EndgameLesson } from '../../core/endgames/curriculum'
import type { OwnEndgame } from '../../core/endgames/fromGames'
import { judgeEndgame, type EndgameResult } from '../../core/endgames/judge'
import type { Color } from '../../core/games/model'
import { checkpointsPassed } from '../../core/levels/levels'
import { isAbortError } from '../../core/util/chunked'
import {
  getEndgameProgress,
  getOwnEndgame,
  loadOwnEndgames,
  recordEndgameAttempt,
  type EndgameProgress,
} from '../../db/endgames'
import { recordActivity } from '../../db/daily'
import { getSharedEngine } from '../../engine/shared'
import { t } from '../../i18n'
import { EvalBar } from '../EvalBar'
import { LevelBadge } from '../Levels'
import { LiveReviewBanner, MoveHistory, type MoveHistoryItem } from '../MoveHistory'
import { formatDate } from '../format'
import { formatEndgameHint, formatEndgameNote } from '../moveComment'
import { formatMoveBadge } from '../moveText'
import { routeHref } from '../router'
import { playMoveSan, playSound } from '../sound'
import { useBoardColors } from '../theme'
import { useLevels } from '../useLevels'

/** Engine strength while defending: enough to punish mistakes, quick on a phone. */
const ENGINE_DEPTH = 12

const SELECTED_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.55)' }
const LAST_MOVE_STYLE: CSSProperties = { backgroundColor: 'rgba(250, 204, 21, 0.35)' }
const TARGET_STYLE: CSSProperties = {
  background: 'radial-gradient(circle, rgba(15, 23, 42, 0.35) 22%, transparent 24%)',
}

const isOwn = (lesson: EndgameLesson): lesson is OwnEndgame => 'gameId' in lesson

function lessonTitle(lesson: EndgameLesson): string {
  return isOwn(lesson)
    ? t('endgame.own.title', { move: Math.ceil(lesson.ply / 2) })
    : t(`endgame.lesson.${lesson.id}` as Parameters<typeof t>[0])
}

export function EndgamesPage({
  username: rawUsername,
  lesson,
}: {
  username: string
  lesson?: string
}) {
  const username = normalizeUsername(rawUsername)
  if (!username) return <p className="text-rose-400">{t('home.username.invalid')}</p>
  return lesson ? (
    <LessonLoader username={username} id={lesson} />
  ) : (
    <EndgameList username={username} />
  )
}

function EndgameList({ username }: { username: string }) {
  const [now] = useState(() => Date.now())
  const [own, setOwn] = useState<OwnEndgame[] | null>(null)
  const [progress, setProgress] = useState<Record<string, EndgameProgress>>({})
  const levels = useLevels(username)

  useEffect(() => {
    const controller = new AbortController()
    void loadOwnEndgames(username, now, { signal: controller.signal })
      .then((list) => {
        if (!controller.signal.aborted) setOwn(list)
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) throw error
      })
    void getEndgameProgress().then((saved) => {
      if (!controller.signal.aborted) setProgress(saved)
    })
    return () => controller.abort()
  }, [username, now])

  return (
    <div className="flex flex-col gap-5">
      <a
        href={routeHref({ name: 'games', username })}
        className="self-start text-sm text-emerald-400 hover:underline"
      >
        ← {t('nav.backToGames')}
      </a>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{t('endgame.title')}</h1>
        <p className="text-sm text-slate-400">{t('endgame.intro')}</p>
      </header>

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/95 p-4">
        <div className="min-h-9">{levels && <LevelBadge stats={levels.endgame} />}</div>
        <a
          href={routeHref({ name: 'pack', username, theme: 'endgame' })}
          className="inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
        >
          {t('endgame.puzzles')} →
        </a>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{t('endgame.own.heading')}</h2>
        {own === null ? (
          <p className="text-sm text-slate-400">{t('endgame.loading')}</p>
        ) : own.length === 0 ? (
          <p className="rounded-xl border border-slate-800 bg-slate-900 p-3 text-sm text-slate-300">
            {t('endgame.own.empty')}
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {own.map((drill) => (
              <LessonCard
                key={drill.id}
                href={routeHref({ name: 'endgames', username, lesson: drill.id })}
                title={lessonTitle(drill)}
                body={t('endgame.own.body', {
                  date: formatDate(drill.endTime),
                  win: Math.round(drill.winBefore),
                  move: drill.playedSan,
                })}
                lesson={drill}
                progress={progress[drill.id]}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="flex items-baseline justify-between gap-2 font-semibold">
          {t('endgame.curriculum.heading')}
          <span className="text-sm font-medium text-slate-400 tabular-nums">
            {t('endgame.checkpoints', {
              passed: checkpointsPassed(progress),
              total: CURRICULUM.length,
            })}
          </span>
        </h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {CURRICULUM.map((lesson) => (
            <LessonCard
              key={lesson.id}
              href={routeHref({ name: 'endgames', username, lesson: lesson.id })}
              title={lessonTitle(lesson)}
              body={t(`endgame.desc.${lesson.id}` as Parameters<typeof t>[0])}
              lesson={lesson}
              progress={progress[lesson.id]}
            />
          ))}
        </ul>
      </section>
    </div>
  )
}

function LessonCard({
  href,
  title,
  body,
  lesson,
  progress,
}: {
  href: string
  title: string
  body: string
  lesson: EndgameLesson
  progress: EndgameProgress | undefined
}) {
  return (
    <li>
      <a
        href={href}
        className="flex h-full flex-col gap-1 rounded-xl border border-slate-800 bg-slate-900 p-3 hover:border-slate-600"
      >
        <span className="flex items-center justify-between gap-2">
          <span className="font-medium">{title}</span>
          {progress?.solved && (
            <span className="text-xs text-emerald-400">✓ {t('endgame.solved')}</span>
          )}
        </span>
        <span className="text-sm text-slate-400">{body}</span>
        <span className="text-xs text-slate-500">
          {t(`endgame.goal.${lesson.goal}`, { moves: lesson.moveLimit })}
          {progress && ` · ${t('endgame.attempts', { count: progress.attempts })}`}
        </span>
      </a>
    </li>
  )
}

function LessonLoader({ username, id }: { username: string; id: string }) {
  const curriculum = CURRICULUM.find((l) => l.id === id)
  const [own, setOwn] = useState<OwnEndgame | null | undefined>(curriculum ? null : undefined)

  useEffect(() => {
    if (!curriculum) void getOwnEndgame(id).then(setOwn)
  }, [curriculum, id])

  const back = (
    <a
      href={routeHref({ name: 'endgames', username })}
      className="self-start text-sm text-emerald-400 hover:underline"
    >
      ← {t('endgame.back')}
    </a>
  )
  const lesson = curriculum ?? own
  if (lesson === undefined) return <p className="text-slate-400">{t('endgame.loading')}</p>
  if (lesson === null) {
    return (
      <div className="flex flex-col gap-3">
        {back}
        <p className="text-rose-400">{t('endgame.notFound')}</p>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      {back}
      <Play key={lesson.id} lesson={lesson} username={username} />
    </div>
  )
}

type Phase =
  | { status: 'playing'; thinking: boolean }
  | { status: 'done'; result: Exclude<EndgameResult, { outcome: 'continue' }> }
  | { status: 'error'; message: string }

function Play({ lesson, username }: { lesson: EndgameLesson; username: string }) {
  const chess = useRef(new Chess(lesson.fen))
  const boardColors = useBoardColors()
  const [fen, setFen] = useState(lesson.fen)
  const [historySteps, setHistorySteps] = useState<
    { san: string; from: string; to: string; fenAfter: string }[]
  >([])
  const [viewPly, setViewPly] = useState<number | null>(null)
  const [userMoves, setUserMoves] = useState(0)
  const [phase, setPhase] = useState<Phase>({ status: 'playing', thinking: false })
  const [selected, setSelected] = useState<Square | null>(null)
  const [liveEval, setLiveEval] = useState<{ score: Score; turn: Color } | null>(null)
  const [moveFeedback, setMoveFeedback] = useState<{
    tone: 'good' | 'warn'
    text: string
    note: string | null
  } | null>(null)
  const [hintMove, setHintMove] = useState<MoveDetails | null>(null)
  const [hintExplanation, setHintExplanation] = useState<EndgameHintExplanation | null>(null)
  const [hintLoading, setHintLoading] = useState(false)
  const [statusSeen, setStatusSeen] = useState(false)
  /** A hint was shown in this attempt, so winning it does not count as solved. */
  const [hinted, setHinted] = useState(false)
  const promoted = useRef(false)
  const attempt = useRef(0)
  const hintReq = useRef(0)
  const phaseRef = useRef<Phase>(phase)

  const updatePhase = useCallback((next: Phase) => {
    phaseRef.current = next
    setPhase(next)
  }, [])

  useEffect(() => {
    void getSharedEngine().catch(() => undefined)
  }, [])

  const livePly = historySteps.length
  const displayedPly = viewPly !== null ? Math.max(0, Math.min(livePly, viewPly)) : livePly
  const isReviewingPast = viewPly !== null && displayedPly < livePly
  const displayedStep = displayedPly > 0 ? historySteps[displayedPly - 1] : null
  const displayedFen = isReviewingPast ? (displayedStep?.fenAfter ?? lesson.fen) : fen
  const lastMove = displayedStep ? { from: displayedStep.from, to: displayedStep.to } : null

  const myPrefix = lesson.color === 'white' ? 'w' : 'b'
  const canMove = phase.status === 'playing' && !phase.thinking && !isReviewingPast

  const ownPlayed = useMemo(
    () => (isOwn(lesson) ? describeMove(lesson.fen, lesson.playedSan) : null),
    [lesson],
  )

  const restart = useCallback(() => {
    // The page gets shorter now. Without this the browser returns to the old offset as soon as the
    // move list makes it long again, which pushes the board off screen after the first move.
    window.scrollTo(0, 0)
    attempt.current++
    hintReq.current++
    chess.current = new Chess(lesson.fen)
    promoted.current = false
    setFen(lesson.fen)
    setHistorySteps([])
    setViewPly(null)
    setUserMoves(0)
    setSelected(null)
    setLiveEval(null)
    setMoveFeedback(null)
    setHintMove(null)
    setHintExplanation(null)
    setHintLoading(false)
    setStatusSeen(false)
    setHinted(false)
    updatePhase({ status: 'playing', thinking: false })
  }, [lesson.fen, updatePhase])

  async function requestHint() {
    if (!canMove || hintLoading) return
    setHintLoading(true)
    const run = attempt.current
    const req = ++hintReq.current
    const currentFen = chess.current.fen()
    const startPlies = chess.current.history().length
    const history = chess.current.history({ verbose: true }).map((m) => m.lan)
    const isStale = () =>
      run !== attempt.current ||
      req !== hintReq.current ||
      phaseRef.current.status !== 'playing' ||
      chess.current.history().length !== startPlies ||
      chess.current.fen() !== currentFen
    try {
      const engine = await getSharedEngine()
      if (isStale()) return
      const res = await engine.evaluate(
        { startFen: lesson.fen, moves: history, fen: currentFen },
        { depth: ENGINE_DEPTH, priority: 'interactive', maxTimeMs: 1500 },
      )
      if (isStale()) return
      setLiveEval({ score: res.score, turn: sideToMove(currentFen) })
      if (res.bestMove) {
        const described = describeMove(currentFen, res.bestMove)
        setHintMove(described)
        if (described) {
          setStatusSeen(true)
          setHinted(true)
        }
        setHintExplanation(
          described
            ? explainEndgameHint({
                fen: currentFen,
                bestUci: res.bestMove,
                goal: lesson.goal,
                color: lesson.color,
              })
            : null,
        )
      }
    } finally {
      if (run === attempt.current && req === hintReq.current) setHintLoading(false)
    }
  }

  function judge(moves: number, score: Score | null) {
    const c = chess.current
    return judgeEndgame({
      goal: lesson.goal,
      color: lesson.color,
      checkmate: c.isCheckmate(),
      rulesDraw:
        c.isStalemate() ||
        c.isInsufficientMaterial() ||
        c.isThreefoldRepetition() ||
        c.isDrawByFiftyMoves(),
      sideToMove: c.turn() === 'w' ? 'white' : 'black',
      userMoves: moves,
      moveLimit: lesson.moveLimit,
      score,
      promoted: promoted.current,
    })
  }

  function finish(result: EndgameResult, moves: number) {
    if (result.outcome === 'continue') return false
    playSound(result.outcome === 'success' ? 'correct' : 'wrong')
    updatePhase({ status: 'done', result })
    void recordEndgameAttempt(lesson.id, result.outcome === 'success' && !hinted, moves)
    void recordActivity()
    return true
  }

  function tryMove(from: string, to: string): boolean {
    if (!canMove) return false
    const fenBeforeUser = chess.current.fen()
    let move
    try {
      move = chess.current.move({ from, to, promotion: 'q' })
    } catch {
      return false
    }
    playMoveSan(move.san)
    if (move.promotion) promoted.current = true
    const moves = userMoves + 1
    setUserMoves(moves)
    setSelected(null)
    hintReq.current++
    setHintMove(null)
    setHintExplanation(null)
    setHintLoading(false)
    setViewPly(null)
    const userUci = move.lan
    const afterUser = chess.current.fen()
    setHistorySteps((prev) => [
      ...prev,
      { san: move.san, from: move.from, to: move.to, fenAfter: afterUser },
    ])
    setFen(afterUser)
    if (finish(judge(moves, null), moves)) return true

    updatePhase({ status: 'playing', thinking: true })
    const run = attempt.current
    void (async () => {
      try {
        const engine = await getSharedEngine()
        const afterUserFen = chess.current.fen()
        const history = chess.current.history({ verbose: true }).map((m) => m.lan)
        const reply = await engine.evaluate(
          { startFen: lesson.fen, moves: history, fen: afterUserFen },
          { depth: ENGINE_DEPTH, priority: 'interactive', maxTimeMs: 1500 },
        )
        if (run !== attempt.current) return // restarted meanwhile
        const oppTurn = sideToMove(afterUserFen)
        setLiveEval({ score: reply.score, turn: oppTurn })
        const userPerspective = flipScore(reply.score)
        const displayScore = formatScore(reply.score, oppTurn)
        const ok =
          lesson.goal === 'draw'
            ? userPerspective.type === 'cp'
              ? userPerspective.value >= -150
              : userPerspective.value > 0
            : userPerspective.type === 'mate'
              ? userPerspective.value > 0
              : userPerspective.value >= 350
        const coachNote = explainEndgameMoveFeedback({
          fenBefore: fenBeforeUser,
          uci: userUci,
          goal: lesson.goal,
          color: lesson.color,
          isGood: ok,
        })
        const evalKey =
          lesson.goal === 'draw'
            ? ok
              ? 'endgame.eval.drawGood'
              : 'endgame.eval.drawWarn'
            : ok
              ? 'endgame.eval.good'
              : 'endgame.eval.warn'
        setMoveFeedback({
          tone: ok ? 'good' : 'warn',
          text: t(evalKey, { score: displayScore }),
          note: coachNote ? formatEndgameNote(coachNote) : null,
        })
        if (finish(judge(moves, reply.score), moves)) return
        if (reply.bestMove) {
          const r = chess.current.move({
            from: reply.bestMove.slice(0, 2),
            to: reply.bestMove.slice(2, 4),
            promotion: reply.bestMove.length > 4 ? reply.bestMove.slice(4, 5) : undefined,
          })
          playMoveSan(r.san)
          const afterBot = chess.current.fen()
          setHistorySteps((prev) => [
            ...prev,
            { san: r.san, from: r.from, to: r.to, fenAfter: afterBot },
          ])
          setFen(afterBot)
        }
        if (finish(judge(moves, null), moves)) return
        updatePhase({ status: 'playing', thinking: false })
      } catch (error) {
        if (run !== attempt.current) return
        updatePhase({
          status: 'error',
          message: error instanceof Error ? error.message : String(error),
        })
      }
    })()
    return true
  }

  const targets = useMemo(
    () =>
      selected && canMove
        ? new Chess(displayedFen)
            .moves({ square: selected, verbose: true })
            .map((m) => m.to as string)
        : [],
    [displayedFen, selected, canMove],
  )

  function onSquareClick(square: string, pieceType: string | undefined) {
    if (!canMove) return
    if (selected && targets.includes(square) && tryMove(selected, square)) return
    setSelected(pieceType?.startsWith(myPrefix) ? (square as Square) : null)
  }

  const squareStyles: Record<string, CSSProperties> = {}
  if (lastMove) {
    squareStyles[lastMove.from] = LAST_MOVE_STYLE
    squareStyles[lastMove.to] = LAST_MOVE_STYLE
  }
  if (selected && canMove) {
    squareStyles[selected] = SELECTED_STYLE
    for (const square of targets) squareStyles[square] = TARGET_STYLE
  }

  const arrows =
    hintMove && !isReviewingPast
      ? [{ startSquare: hintMove.from, endSquare: hintMove.to, color: 'rgba(16, 185, 129, 0.9)' }]
      : []

  const moveHistoryItems: MoveHistoryItem[] = useMemo(
    () => historySteps.map((s, idx) => ({ ply: idx + 1, san: s.san })),
    [historySteps],
  )
  const blackStarts = lesson.fen.split(' ')[1] === 'b'
  const startMoveNumber = Number(lesson.fen.split(' ')[5] ?? '1') || 1

  const isThinking = phase.status === 'playing' && phase.thinking
  let statusContent: ReactNode = null
  if (phase.status === 'error') {
    const errorText = t('puzzles.error', { message: phase.message })
    statusContent = (
      <p className="text-rose-400" role="alert">
        {errorText}
      </p>
    )
  } else if (phase.status === 'done') {
    const doneKey = `endgame.result.${phase.result.outcome}.${phase.result.reason}` as Parameters<
      typeof t
    >[0]
    statusContent = (
      <p
        role="status"
        className={`rounded-xl border p-4 text-base font-semibold ${
          phase.result.outcome === 'success'
            ? 'border-emerald-700 bg-emerald-950/40 text-emerald-300'
            : 'border-rose-800 bg-rose-950/30 text-rose-300'
        }`}
      >
        {t(doneKey)}
        {phase.result.outcome === 'success' && hinted && (
          <span className="mt-1 block text-sm font-medium text-slate-300">
            {t('endgame.result.hinted')}
          </span>
        )}
      </p>
    )
  } else if (hintMove) {
    statusContent = (
      <div className="flex flex-col gap-1 rounded-xl border border-sky-700/70 bg-sky-950/30 px-3.5 py-2.5 text-sky-200">
        <div className="flex items-center gap-2 text-[15px] font-semibold">
          <span>💡 {t('endgame.hintShown', { move: formatMoveBadge(hintMove) })}</span>
          <span className="font-mono text-xs font-normal text-slate-400">({hintMove.san})</span>
        </div>
        {hintExplanation && (
          <p className="text-sm font-normal leading-relaxed text-sky-100/90">
            {formatEndgameHint(hintExplanation)}
          </p>
        )}
      </div>
    )
  } else if (moveFeedback) {
    statusContent = (
      <div
        role="status"
        className={`flex flex-col gap-1 rounded-xl border px-3.5 py-2.5 ${
          moveFeedback.tone === 'good'
            ? 'border-emerald-700/70 bg-emerald-950/35 text-emerald-200'
            : 'border-amber-700/70 bg-amber-950/35 text-amber-200'
        }`}
      >
        <p className="text-[15px] font-medium">{moveFeedback.text}</p>
        {moveFeedback.note && (
          <p className="text-sm font-normal leading-relaxed opacity-90">{moveFeedback.note}</p>
        )}
      </div>
    )
  }
  const showStatusSlot = statusSeen || statusContent !== null

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      <div className="flex w-full max-w-[592px] flex-col gap-2.5 self-center lg:self-start">
        <div className="flex items-stretch gap-2">
          {/* Reserve EvalBar width before the first eval so the board never shrinks. */}
          {liveEval ? (
            <EvalBar score={liveEval.score} sideToMove={liveEval.turn} orientation={lesson.color} />
          ) : (
            <div aria-hidden="true" className="w-6 shrink-0 sm:w-7" />
          )}
          <div className="club-board-frame min-w-0 flex-1">
            <div className="aspect-square w-full touch-none select-none overflow-hidden rounded-[6px]">
              <Board
                options={{
                  id: 'endgame-board',
                  position: displayedFen,
                  boardOrientation: lesson.color,
                  allowDragging: canMove,
                  canDragPiece: ({ piece }) => canMove && piece.pieceType.startsWith(myPrefix),
                  onPieceDrop: ({ sourceSquare, targetSquare }) =>
                    targetSquare ? tryMove(sourceSquare, targetSquare) : false,
                  onSquareClick: ({ piece, square }) => onSquareClick(square, piece?.pieceType),
                  arrows,
                  allowDrawingArrows: true,
                  squareStyles,
                  animationDurationInMs: 150,
                  ...boardColors,
                }}
              />
            </div>
          </div>
        </div>
        {isReviewingPast && <LiveReviewBanner onReturnToLive={() => setViewPly(null)} />}
      </div>

      <aside className="flex min-w-0 flex-1 flex-col gap-3 text-sm">
        <div className="flex flex-col gap-2 rounded-2xl border border-slate-800 border-t-[3px] border-t-violet-400 bg-slate-900/95 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-lg font-bold text-slate-100">{lessonTitle(lesson)}</p>
            <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 font-mono text-xs text-slate-300 tabular-nums">
              {t('endgame.moves', { used: userMoves, limit: lesson.moveLimit })}
            </span>
          </div>
          <p className="flex flex-col text-[15px] text-slate-200 sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-1.5">
            <span>{t(`endgame.goal.${lesson.goal}`, { moves: lesson.moveLimit })}</span>
            <span aria-hidden="true" className="hidden text-slate-500 sm:inline">
              ·
            </span>
            {/* Fixed min-width on wide screens keeps wrapping stable while thinking. */}
            <span
              role="status"
              className={isThinking ? 'text-slate-400 sm:min-w-[12rem]' : 'sm:min-w-[12rem]'}
            >
              {isThinking
                ? t('endgame.thinking')
                : t('puzzles.toMove', { color: t(`color.${lesson.color}`) })}
            </span>
          </p>
          {!isOwn(lesson) && (
            <p className="text-sm leading-relaxed text-slate-400">
              {t(`endgame.hint.${lesson.id}` as Parameters<typeof t>[0])}
            </p>
          )}
          {isOwn(lesson) && (
            <p className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-sm text-slate-300">
              {t('endgame.own.context', {
                move: ownPlayed ? formatMoveBadge(ownPlayed) : lesson.playedSan,
              })}
            </p>
          )}
        </div>

        {/* Keep a fixed floor height once filled so controls below do not jump between moves. */}
        {showStatusSlot && <div className="min-h-[5.75rem]">{statusContent}</div>}

        <div className="flex flex-wrap gap-2">
          {phase.status === 'playing' && (
            <button
              type="button"
              disabled={!canMove || hintLoading}
              onClick={() => void requestHint()}
              className="min-h-11 rounded-lg border border-sky-600/70 bg-sky-950/30 px-4 font-medium text-sky-200 transition-colors hover:border-sky-400 disabled:opacity-40"
            >
              💡 {hintLoading ? '…' : t('endgame.hintBtn')}
            </button>
          )}
          <button
            type="button"
            onClick={restart}
            className="min-h-11 rounded-lg border border-slate-600 px-4 font-medium hover:border-slate-400"
          >
            ↺ {t('endgame.restart')}
          </button>
          {isOwn(lesson) && (
            <a
              href={routeHref({ name: 'game', username, id: lesson.gameId, ply: lesson.ply })}
              className="grid min-h-11 place-items-center rounded-lg border border-slate-700 px-4 text-slate-200 hover:border-slate-500"
            >
              📜 {t('endgame.own.viewGame')}
            </a>
          )}
        </div>

        <MoveHistory
          moves={moveHistoryItems}
          activePly={displayedPly}
          onSelectPly={(p) => setViewPly(p >= livePly ? null : p)}
          blackStarts={blackStarts}
          startMoveNumber={startMoveNumber}
          showControls
          enableKeyboard
        />
      </aside>
    </div>
  )
}
