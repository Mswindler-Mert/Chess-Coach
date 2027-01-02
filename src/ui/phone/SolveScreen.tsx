import { useEffect, useState, type CSSProperties } from 'react'
import { Board } from '../Board'
import type { Square } from 'chess.js'
import { PLAN_PUZZLES } from '../../core/training/daily'
import { countDoneToday } from '../../core/training/dailyPath'
import { ALL_PUZZLES, type Puzzle } from '../../core/training/puzzles'
import { analysisRunner } from '../../engine/runner'
import { t } from '../../i18n'
import { useAnalysisRunner } from '../analysisStyles'
import { formatBestReason, formatPlayedReason } from '../moveText'
import { usePuzzleAttempt, usePuzzleSession, type PuzzleSession } from '../puzzleSession'
import { navigate, parseRoute, routeHref } from '../router'
import { useBoardColors } from '../theme'
import { Icon, Notice } from './parts'
import { roundOf, solvedTitle } from './solveText'

const LAST_MOVE: CSSProperties = { backgroundColor: 'rgba(255, 207, 63, 0.45)' }
const SELECTED: CSSProperties = { boxShadow: 'inset 0 0 0 4px #ffcf3f' }
const HINT: CSSProperties = { boxShadow: 'inset 0 0 0 4px #ff4d6a' }
const TARGET: CSSProperties = {
  background: 'radial-gradient(circle, rgba(11, 34, 68, 0.6) 20%, transparent 22%)',
}
const CAPTURE: CSSProperties = {
  background:
    'radial-gradient(circle, transparent 54%, rgba(11, 34, 68, 0.6) 56%, rgba(11, 34, 68, 0.6) 68%, transparent 70%)',
}
const ARROW_GOOD = '#1fae62'
const ARROW_BAD = '#ff4d6a'

/** Solving puzzles, one at a time, without the tab bar. */
export function SolveScreen({
  username,
  puzzleId,
  gameId,
  backHref,
}: {
  username: string
  /** Solve only this one ("solve this mistake"). */
  puzzleId?: string
  /** Solve only this game's mistakes. */
  gameId?: string
  /** Where the user came from. */
  backHref: string
}) {
  // A new key loads the puzzles again, once the first games are analysed.
  const [attempt, setAttempt] = useState(0)
  return (
    <SolveVisit
      key={attempt}
      username={username}
      puzzleId={puzzleId}
      gameId={gameId}
      backHref={backHref}
      onReload={() => setAttempt((n) => n + 1)}
    />
  )
}

function SolveVisit({
  username,
  puzzleId,
  gameId,
  backHref,
  onReload,
}: {
  username: string
  puzzleId?: string
  gameId?: string
  backHref: string
  onReload: () => void
}) {
  const visit = usePuzzleSession(username, ALL_PUZZLES, puzzleId, gameId)
  const { set, plan, progress, current } = visit
  if (!set || !plan || !progress) return <Notice title={t('phone.loading')} />
  if (!current) {
    return (
      <NoPuzzles
        username={username}
        analyzed={set.analyzed > 0}
        mistakes={set.puzzles.length > 0}
        onReload={onReload}
      />
    )
  }
  return (
    <SolveRound
      visit={visit}
      current={current}
      backHref={backHref}
      round={
        puzzleId || gameId
          ? { start: 0, goal: puzzleId ? 1 : set.puzzles.length }
          : roundOf(
              countDoneToday(progress.values(), new Date(visit.now)).puzzles,
              plan.due + plan.fresh,
              PLAN_PUZZLES,
            )
      }
    />
  )
}

function NoPuzzles({
  username,
  analyzed,
  mistakes,
  onReload,
}: {
  username: string
  analyzed: boolean
  mistakes: boolean
  onReload: () => void
}) {
  const runner = useAnalysisRunner()
  const working = runner.status === 'running' && runner.username === username
  useEffect(() => {
    if (mistakes) return undefined
    return analysisRunner.onSaved(onReload)
  }, [mistakes, onReload])
  return (
    <Notice
      title={mistakes ? t('phone.solve.allDone') : t('phone.solve.none')}
      text={
        mistakes
          ? undefined
          : working
            ? t('phone.solve.analyzing')
            : analyzed
              ? t('phone.solve.noMistakes')
              : t('phone.solve.noGames')
      }
      action={
        <div className="flex flex-col gap-4">
          <a href={routeHref({ name: 'pack', username })} className="ph-btn ph-btn-main">
            {t('warmup.pack')}
          </a>
          <a href={routeHref({ name: 'overview', username })} className="ph-btn">
            {t('phone.solve.toToday')}
          </a>
        </div>
      }
    />
  )
}

function SolveRound({
  visit,
  current,
  round: firstRound,
  backHref,
}: {
  visit: PuzzleSession
  current: Puzzle
  round: { start: number; goal: number }
  backHref: string
}) {
  // Fixed when the visit starts: answers change the counts it was made from.
  const [round] = useState(firstRound)
  const done = Math.min(round.goal, round.start + visit.session.total)
  const finished = done >= round.goal || !visit.canNext
  return (
    <>
      <header className="flex items-center gap-3 px-3 py-4">
        <a
          href={backHref}
          aria-label={t('phone.solve.quit')}
          className="grid size-12 shrink-0 place-items-center"
        >
          <Icon name="close" size={28} />
        </a>
        <div
          role="progressbar"
          aria-label={t('phone.solve.progress')}
          aria-valuemin={0}
          aria-valuemax={round.goal}
          aria-valuenow={done}
          className="mr-2 h-[18px] flex-1 overflow-hidden rounded-full bg-(--ph-bar)"
        >
          <div
            className="h-full rounded-full bg-(--ph-main) transition-[width] duration-300"
            style={{ width: `${(done / round.goal) * 100}%` }}
          />
        </div>
      </header>
      <SolveBoard
        key={current.id}
        puzzle={current}
        visit={visit}
        nextLabel={finished ? t('phone.solve.finish') : t('phone.solve.next')}
        onNext={finished ? () => navigate(parseRoute(backHref)) : visit.onNext}
      />
    </>
  )
}

function SolveBoard({
  puzzle,
  visit,
  nextLabel,
  onNext,
}: {
  puzzle: Puzzle
  visit: PuzzleSession
  nextLabel: string
  onNext: () => void
}) {
  const boardColors = useBoardColors()
  const [why, setWhy] = useState(false)
  const {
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
  } = usePuzzleAttempt({ puzzle, onAnswered: visit.onAnswered })

  const done = answer.status === 'done' ? answer : null
  const correct = done?.result.correct ?? false
  const played = why ? coaching?.played : undefined
  const styles: Record<string, CSSProperties> = {}
  let arrows: { startSquare: string; endSquare: string; color: string }[] = []
  let position = puzzle.fen

  if (played) {
    position = played.move.fenAfter
    styles[played.move.from] = LAST_MOVE
    styles[played.move.to] = LAST_MOVE
    if (played.enemyReply) arrows = [arrow(played.enemyReply.uci, ARROW_BAD)]
  } else if (done && correct && done.uci) {
    position = done.fen
    styles[done.uci.slice(0, 2)] = LAST_MOVE
    styles[done.uci.slice(2, 4)] = LAST_MOVE
  } else if (done) {
    arrows = [arrow(puzzle.solution.uci, ARROW_GOOD)]
  } else if (answer.status === 'checking') {
    position = answer.fen
  } else {
    if (opponentLastMove && !introDone) position = opponentLastMove.fenBefore
    else if (opponentLastMove) {
      styles[opponentLastMove.from] = LAST_MOVE
      styles[opponentLastMove.to] = LAST_MOVE
    }
    if (miss && !selected) arrows = [arrow(miss.uci, ARROW_BAD)]
    if (hintLevel > 0) {
      const square = puzzle.solution.uci.slice(0, 2)
      styles[square] = { ...styles[square], ...HINT }
    }
    if (selected) {
      styles[selected] = { ...styles[selected], ...SELECTED }
      for (const { to, capture } of targets) {
        styles[to] = { ...styles[to], ...(capture ? CAPTURE : TARGET) }
      }
    }
  }

  const line =
    answer.status === 'checking'
      ? t('phone.solve.checking')
      : answer.status === 'error'
        ? t('puzzles.error', { message: answer.message })
        : hintLevel > 0
          ? t('phone.solve.hintPiece')
          : miss
            ? t('phone.solve.retry')
            : t(`phone.solve.turn.${puzzle.color}`)

  const explanation = !done
    ? null
    : why && coaching
      ? t('phone.solve.inGame', { text: formatPlayedReason(coaching) })
      : coaching
        ? formatBestReason(
            coaching.best.move,
            coaching.best.reason,
            undefined,
            coaching.best.pvOutcome,
          )
        : t('puzzles.gameMove', { move: puzzle.played.san })

  return (
    <main className="flex flex-1 flex-col justify-between gap-5">
      <div className="mx-auto w-[calc(100%-26px)] max-w-[max(280px,calc(100dvh-330px))] rounded-3xl bg-(--ph-bar) p-2.5 shadow-[0_8px_0_var(--ph-shadow)]">
        <div className="aspect-square w-full touch-none overflow-hidden rounded-[14px] select-none">
          <Board
            options={{
              id: 'phone-puzzle-board',
              position,
              boardOrientation: puzzle.color,
              showNotation: false,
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
              squareStyles: styles,
              animationDurationInMs: 150,
              ...boardColors,
            }}
          />
        </div>
      </div>

      {done ? (
        <section
          className={`ph-panel-in flex flex-col gap-5 rounded-t-[28px] px-5 pt-5 pb-8 ${
            correct ? 'bg-[#17653b]' : 'bg-[#7a2439]'
          }`}
        >
          <div role="status" className="text-white">
            <h1 className="text-[32px] leading-[38px] font-extrabold">
              {correct
                ? t(solvedTitle(coaching?.best.reason))
                : done.uci
                  ? t('phone.solve.wrong')
                  : t('phone.solve.answer')}
            </h1>
            <p className="mt-1 text-lg leading-[26px] font-semibold break-words">{explanation}</p>
          </div>
          <div className={coaching ? 'grid grid-cols-[116px_minmax(0,1fr)] gap-3' : ''}>
            {coaching && (
              <button
                type="button"
                aria-pressed={why}
                onClick={() => setWhy((on) => !on)}
                className={`ph-btn text-white! ${correct ? 'ph-btn-good' : 'ph-btn-bad'}`}
              >
                {t('phone.solve.why')}
              </button>
            )}
            <button type="button" onClick={onNext} className="ph-btn ph-btn-main">
              {nextLabel}
            </button>
          </div>
        </section>
      ) : (
        <section className="flex flex-col gap-6 px-5 pb-8">
          <div className="text-center">
            <h1 className="text-[30px] leading-9 font-extrabold">{t('phone.solve.title')}</h1>
            <p role="status" className="text-xl leading-[30px] font-semibold text-(--ph-muted)">
              {line}
            </p>
          </div>
          {answer.status === 'error' ? (
            <button type="button" onClick={onNext} className="ph-btn">
              {nextLabel}
            </button>
          ) : (
            <button
              type="button"
              disabled={!solving}
              onClick={() => (hintLevel === 0 ? setHintLevel(2) : onReveal())}
              className="ph-btn"
            >
              {hintLevel === 0 ? t('phone.solve.hint') : t('phone.solve.show')}
            </button>
          )}
        </section>
      )}
    </main>
  )
}

function arrow(uci: string, color: string) {
  return { startSquare: uci.slice(0, 2), endSquare: uci.slice(2, 4), color }
}
