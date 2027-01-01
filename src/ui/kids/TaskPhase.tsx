import type { Square } from 'chess.js'
import { useEffect, useState } from 'react'
import { colorAt, movesFrom, play, type KidMove, type Placement } from '../../core/kids/board'
import {
  hintSquares,
  judgeMove,
  judgeTap,
  nextMove,
  startPlay,
  toMove,
  type PlayState,
  type Question,
  type Verdict,
} from '../../core/kids/question'
import {
  answerRight,
  answerWrong,
  currentItem,
  currentQuestion,
  helpLevel,
  markHinted,
  taskOf,
  type Session,
} from '../../core/kids/session'
import type { KidLine, KidStop } from '../../core/kids/types'
import { t } from '../../i18n'
import { KidBoard } from './KidBoard'
import { KidButton, PlayFrame, Steps } from './parts'

/** Time between the moves that explain a tapped answer. */
const SHOW_MS = 650
const HINT_DELAY_MS = 1500

type Phase = 'ask' | 'right' | 'wrong'

interface View {
  /** Goes up with every new position, so the board never carries anything over. */
  serial: number
  session: Session
  play: PlayState
  phase: Phase
  /** The session after this answer; it starts with the next button press. */
  next: Session | null
  say: KidLine | null
  selected: Square | null
  good: Square | null
  bad: Square | null
}

const open = (stop: KidStop, session: Session, serial: number): View | null => {
  const question = currentQuestion(stop, session)
  return question
    ? {
        serial,
        session,
        play: startPlay(question),
        phase: 'ask',
        next: null,
        say: session.streak > 0 ? 'kids.ask.more' : null,
        selected: null,
        good: null,
        bad: null,
      }
    : null
}

/** Dots for every white piece: the hint for "point at it" questions. */
const allWays = (board: Placement): Square[] =>
  (Object.keys(board) as Square[])
    .filter((square) => colorAt(board, square) === 'w')
    .flatMap((square) => movesFrom(board, square))

export function TaskPhase({
  stop,
  initial,
  onSession,
  onEnd,
}: {
  stop: KidStop
  initial: Session
  /** Called after every answer, to store it. */
  onSession: (session: Session) => void
  /** All questions answered, or a quiz lost. */
  onEnd: (session: Session) => void
}) {
  const [view, setView] = useState(() => open(stop, initial, 0))
  const question = view && currentQuestion(stop, view.session)
  const show = view?.phase === 'right' && question?.kind === 'tap' ? question.show : undefined

  // After a right tap the pieces show why.
  useEffect(() => {
    if (!show) return
    const timers = show.map((uci, i) =>
      window.setTimeout(
        () =>
          setView(
            (v) => v && { ...v, play: { ...v.play, board: play(v.play.board, toMove(uci)) } },
          ),
        SHOW_MS * (i + 1),
      ),
    )
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [show])

  if (!view || !question) return null
  const { session, phase, selected } = view
  const item = currentItem(session)!
  const task = taskOf(stop, item.task)
  const quiz = session.mode !== 'learn'
  const wrongHelp = helpLevel(session)
  const help = wrongHelp === 0 && session.hinted ? 1 : wrongHelp
  const asking = phase === 'ask'
  const answer = help === 2 && asking ? nextMove(question, view.play) : null

  const take = (verdict: Verdict, square: Square): boolean => {
    if (verdict.kind === 'ignore') return false
    if (verdict.kind === 'neutral') {
      setView({ ...view, say: verdict.say, selected: null })
      return false
    }
    if (verdict.kind === 'step') {
      setView({
        ...view,
        play: verdict.state,
        say: 'kids.ask.step',
        selected: verdict.state.runner,
      })
      return true
    }
    const right = verdict.kind === 'right'
    const next = right ? answerRight(session) : answerWrong(stop, session)
    onSession(next)
    setView({
      ...view,
      play: verdict.state ?? view.play,
      phase: right ? 'right' : 'wrong',
      next,
      say: right ? task.praise : verdict.say,
      selected: null,
      good: right ? square : null,
      bad: right ? null : square,
    })
    return verdict.state !== undefined
  }

  const move = (m: KidMove): boolean => asking && take(judgeMove(question, view.play, m), m.to)

  const tap = (square: Square) => {
    if (question.kind === 'tap') take(judgeTap(question, view.play, square), square)
    else if (colorAt(view.play.board, square) === 'w') {
      setView({ ...view, selected: square === selected ? null : square })
    } else if (selected) move({ from: selected, to: square })
  }

  const goOn = () => {
    const next = view.next!
    const opened = open(stop, next, view.serial + 1)
    if (opened) setView(opened)
    else onEnd(next)
  }

  const solved = view.next?.items[session.queue[0]!]?.done ? session.queue[0]! : null
  const sameAgain = task.kind === 'reach'

  return (
    <PlayFrame
      title={task.say}
      pose={phase === 'right' ? 'jump' : phase === 'wrong' || help > 0 ? 'think' : 'stand'}
      steps={<Steps session={session} filled={phase === 'right' ? solved : null} />}
      board={
        <KidBoard
          key={view.serial}
          id="kid-task"
          board={view.play.board}
          active={asking}
          selected={selected}
          dots={asking ? dotsFor(question, view, help) : []}
          lights={lightsFor(question, view)}
          rings={ringsFor(question, view, help)}
          good={view.good ? [view.good] : []}
          bad={view.bad ? [view.bad] : []}
          arrow={answer}
          hop={phase === 'right' ? view.good : null}
          onSquare={tap}
          onDrop={move}
          onLift={(square) => question.kind !== 'tap' && setView({ ...view, selected: square })}
        />
      }
      foot={
        asking ? (
          !quiz &&
          help === 0 && (
            <HintButton
              key={view.serial}
              onClick={() => {
                const hinted = markHinted(session)
                onSession(hinted)
                setView({ ...view, session: hinted, say: null })
              }}
            />
          )
        ) : (
          <KidButton main onClick={goOn}>
            {t(
              phase === 'right'
                ? solved === null && view.next!.streak > 0
                  ? 'kids.oneMore'
                  : 'kids.continue'
                : quiz
                  ? 'kids.continue'
                  : sameAgain
                    ? 'kids.again'
                    : 'kids.similar',
            )}
          </KidButton>
        )
      }
    >
      <Words question={question} view={view} help={help} quiz={quiz} />
    </PlayFrame>
  )
}

/**
 * It stands where "Next" stood a moment ago, so it comes a little later: a quick second tap must not
 * use up the hint.
 */
function HintButton({ onClick }: { onClick: () => void }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), HINT_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [])
  if (!ready) return null
  return (
    <KidButton onClick={onClick}>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#ffcf3f"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ width: '1.3em', height: '1.3em' }}
      >
        <path d="M9 18h6M10 21h4M8.500 14.500a6 6 0 1 1 7 0c-.6.5-.9 1-.9 1.500H9.400c0-.5-.3-1-.9-1.500z" />
      </svg>
      {t('kids.hint')}
    </KidButton>
  )
}

/** Where the lit ways come from the second mistake (or a hint) on. */
function dotsFor(question: Question, { play: state, selected }: View, help: number): Square[] {
  if (help === 0) return []
  if (question.kind === 'tap') return help === 1 ? allWays(state.board) : []
  return selected ? movesFrom(state.board, selected) : []
}

function lightsFor(question: Question, { play: state, phase }: View): readonly Square[] {
  if (question.kind === 'reach') return state.left.filter((square) => !state.board[square])
  return question.kind === 'tap' && phase !== 'right' ? (question.lights ?? []) : []
}

function ringsFor(question: Question, { play: state, phase, selected }: View, help: number) {
  if (phase !== 'ask') return []
  if (question.kind === 'tap') return help === 2 ? [question.answer] : []
  const targets = state.left.filter((square) => state.board[square])
  return help > 0 && !selected ? [...targets, ...hintSquares(question, state)] : targets
}

/** What the fox says about the question on screen. */
function Words({
  question,
  view,
  help,
  quiz,
}: {
  question: Question
  view: View
  help: number
  quiz: boolean
}) {
  const { phase, say, session, selected, play: state } = view
  if (phase === 'right') return <p className="kid-good">{t(say!)}</p>
  if (phase === 'wrong') {
    return (
      <>
        <p className="kid-bad">{t('kids.wrong.title')}</p>
        <p>{t(say!)}</p>
        {quiz && (
          <p className="kid-bubble-sub">
            {t(session.mode === 'star' ? 'kids.star.failed' : 'kids.quiz.failed')}
          </p>
        )}
      </>
    )
  }
  const hint: KidLine | null =
    help === 2
      ? question.kind === 'tap'
        ? 'kids.hint.tap'
        : 'kids.hint.show'
      : help === 1
        ? question.kind === 'tap' || selected
          ? 'kids.hint.ways'
          : 'kids.hint.piece'
        : null
  const main: KidLine =
    say ??
    hint ??
    (question.kind === 'tap'
      ? 'kids.ask.tap'
      : question.kind === 'capture' || question.goals.some((goal) => question.board[goal])
        ? 'kids.ask.start'
        : 'kids.ask.reach')
  return (
    <>
      <p>{t(main)}</p>
      {question.kind === 'reach' && (
        <p className="kid-bubble-sub">
          {t('kids.movesLeft', { count: question.limit - state.used })}
        </p>
      )}
    </>
  )
}
