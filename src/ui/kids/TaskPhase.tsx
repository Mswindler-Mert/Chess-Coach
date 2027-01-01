import type { Square } from 'chess.js'
import { useEffect, useState } from 'react'
import { attacks, checkArrows, waysFrom } from '../../core/kids/attack'
import {
  colorAt,
  movesFrom,
  play,
  typeAt,
  type KidMove,
  type Placement,
} from '../../core/kids/board'
import {
  hintSquares,
  judgeMove,
  judgeTap,
  lookFirst,
  nextMove,
  riskyWays,
  sightOf,
  startPlay,
  toMove,
  type LookFirst,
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
import type { KidLine, KidStop, MoveAim } from '../../core/kids/types'
import { t } from '../../i18n'
import { KidBoard } from './KidBoard'
import { KidButton, PlayFrame, Steps } from './parts'

/** Time between the moves that explain a tapped answer. */
const SHOW_MS = 650
const HINT_DELAY_MS = 1500
/** The child sees its own move before the lynx answers it. */
const REPLY_MS = 800
/** An answer this soon after the question came without looking. To be tuned with real children. */
const FAST_MS = 2500
const FAST_WRONGS = 2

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
  /** Above it, when half of a wrong move was right. */
  title: KidLine | null
  selected: Square | null
  /** The piece that shows where it looks. */
  looking: Square | null
  good: Square | null
  bad: Square | null
  /** How the lynx answers a wrong move, and whether it has done so. */
  reply: KidMove | null
  replied: boolean
  openedAt: number
  /** Wrong answers in a row that came too fast. */
  fast: number
  /** The child has to point at what matters before it may answer. */
  gate: LookFirst | null
  /** Wrong tries at that; soon the piece glows. */
  gateMisses: number
}

const open = (stop: KidStop, session: Session, serial: number, fast: number): View | null => {
  const question = currentQuestion(stop, session)
  if (!question) return null
  const gate = fast >= FAST_WRONGS ? lookFirst(question) : null
  return {
    serial,
    session,
    play: startPlay(question),
    phase: 'ask',
    next: null,
    say: gate ? gate.say : session.streak > 0 ? 'kids.ask.more' : null,
    title: null,
    selected: null,
    looking: null,
    good: null,
    bad: null,
    reply: null,
    replied: false,
    openedAt: Date.now(),
    fast: gate ? 0 : fast,
    gate,
    gateMisses: 0,
  }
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
  const [view, setView] = useState(() => open(stop, initial, 0, 0))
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

  // After a wrong move the lynx shows what is wrong with it.
  const reply = view?.reply
  useEffect(() => {
    if (!reply) return
    const timer = window.setTimeout(
      () =>
        setView(
          (v) =>
            v && {
              ...v,
              replied: true,
              play: { ...v.play, board: play(v.play.board, reply) },
            },
        ),
      REPLY_MS,
    )
    return () => window.clearTimeout(timer)
  }, [reply])

  if (!view || !question) return null
  const { session, phase, selected, looking, gate } = view
  const { board } = view.play
  const item = currentItem(session)!
  const task = taskOf(stop, item.task)
  const quiz = session.mode !== 'learn'
  const wrongHelp = helpLevel(session)
  const help = wrongHelp === 0 && session.hinted ? 1 : wrongHelp
  const asking = phase === 'ask'
  const asleep = question.kind === 'move' ? question.asleep : undefined
  const answer = help === 2 && asking ? nextMove(question, view.play) : null

  const take = (verdict: Verdict, square: Square): boolean => {
    if (verdict.kind === 'ignore') return false
    if (verdict.kind === 'neutral') {
      setView({ ...view, say: verdict.say, selected: null, looking: null })
      return false
    }
    if (verdict.kind === 'step') {
      setView({
        ...view,
        play: verdict.state,
        say: question.kind === 'tap' ? 'kids.ask.other' : 'kids.ask.step',
        selected: verdict.state.runner,
        looking: null,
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
      title: verdict.kind === 'wrong' ? (verdict.title ?? null) : null,
      selected: null,
      looking: null,
      good: right ? square : null,
      bad: right ? null : square,
      reply: verdict.kind === 'wrong' ? (verdict.reply ?? null) : null,
      fast: right || Date.now() - view.openedAt > FAST_MS ? 0 : view.fast + 1,
    })
    return verdict.state !== undefined
  }

  /** Too fast twice: first point at the piece that matters. True while that is still to do. */
  const stopAndLook = (square: Square): boolean => {
    if (!gate) return false
    if (gate.squares.includes(square)) {
      setView({ ...view, gate: null, looking: square, say: 'kids.gate.done' })
    } else if (board[square]) {
      setView({
        ...view,
        looking: null,
        say: 'kids.gate.no',
        gateMisses: view.gateMisses + 1,
      })
    }
    return true
  }

  const move = (m: KidMove): boolean => {
    if (!asking) return false
    if (gate) {
      setView({ ...view, say: gate.say })
      return false
    }
    return take(judgeMove(question, view.play, m), m.to)
  }

  const look = (square: Square) => {
    const same = square === looking
    setView({
      ...view,
      selected: null,
      looking: same ? null : square,
      say: same ? null : 'kids.ask.looks',
    })
  }

  const tap = (square: Square) => {
    if (stopAndLook(square)) return
    if (question.kind === 'tap') {
      const verdict = judgeTap(question, view.play, square)
      if (verdict.kind !== 'ignore') take(verdict, square)
      else if (question.sight && board[square]) {
        const same = square === looking
        setView({ ...view, looking: same ? null : square, say: same ? null : 'kids.ask.sight' })
      }
    } else if (asleep?.includes(square)) {
      setView({ ...view, selected: null, looking: null, say: 'kids.neutral.asleep' })
    } else if (colorAt(board, square) === 'w') {
      const again = square === selected
      setView({ ...view, selected: again ? null : square, looking: null, say: null })
    } else if (selected) move({ from: selected, to: square })
    else if (question.kind === 'move' && board[square]) look(square)
  }

  const goOn = () => {
    const next = view.next!
    const opened = open(stop, next, view.serial + 1, view.fast)
    if (opened) setView(opened)
    else onEnd(next)
  }

  const solved = view.next?.items[session.queue[0]!]?.done ? session.queue[0]! : null
  const sameAgain = task.kind === 'reach' && !task.changes
  const ways = asking ? dotsFor(question, view, help) : []
  const found =
    question.kind === 'tap' ? question.answers.filter((a) => !view.play.left.includes(a)) : []

  return (
    <PlayFrame
      title={task.say}
      pose={phase === 'right' ? 'jump' : phase === 'wrong' || help > 0 ? 'think' : 'stand'}
      steps={<Steps session={session} filled={phase === 'right' ? solved : null} />}
      board={
        <KidBoard
          key={view.serial}
          id="kid-task"
          board={board}
          active={asking}
          selected={selected}
          dots={ways}
          looks={asking ? looksFor(question, view) : []}
          asleep={asleep?.filter((square) => board[square] === question.board[square])}
          values={stop.values}
          lights={lightsFor(question, view)}
          rings={ringsFor(question, view, help)}
          good={view.good ? [view.good, ...found] : found}
          bad={
            view.replied && view.reply
              ? [view.reply.from, view.reply.to]
              : view.bad
                ? [view.bad]
                : asking && help === 1 && question.kind === 'move' && selected
                  ? riskyWays(board, selected)
                  : []
          }
          arrow={answer}
          threats={view.replied ? [] : view.reply ? [view.reply] : checkArrows(board)}
          hop={phase === 'right' ? view.good : null}
          onSquare={tap}
          onDrop={move}
          onLift={(square) =>
            question.kind !== 'tap' &&
            !gate &&
            setView({ ...view, selected: square, looking: null, say: null })
          }
        />
      }
      foot={
        asking ? (
          !quiz &&
          !gate &&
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
        ) : view.reply && !view.replied ? null : (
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
      <Words
        question={question}
        view={view}
        help={help}
        quiz={quiz}
        values={stop.values ?? false}
      />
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
function dotsFor(
  question: Question,
  { play: state, selected, looking }: View,
  help: number,
): Square[] {
  if (question.kind === 'tap') {
    const own =
      looking && colorAt(state.board, looking) === 'w' ? sightOf(state.board, looking) : []
    return help === 1 && !question.sight ? allWays(state.board) : own
  }
  // From the river on the ways are known; what matters is where they lead.
  if (question.kind === 'move') {
    return selected && !question.asleep?.includes(selected) ? waysFrom(state.board, selected) : []
  }
  return help > 0 && selected ? movesFrom(state.board, selected) : []
}

/** Where the lynx's piece looks. In "point at it" questions only the way there, not its end. */
function looksFor(question: Question, { play: { board }, looking }: View): Square[] {
  if (!looking || colorAt(board, looking) !== 'b') return []
  return question.kind === 'tap' ? sightOf(board, looking) : attacks(board, looking)
}

function lightsFor(question: Question, { play: state, phase }: View): readonly Square[] {
  if (question.kind === 'reach') return state.left.filter((square) => !state.board[square])
  return question.kind === 'tap' && phase !== 'right' ? (question.lights ?? []) : []
}

function ringsFor(
  question: Question,
  { play: state, phase, selected, gate, gateMisses }: View,
  help: number,
) {
  if (phase !== 'ask') return []
  if (gate) return gateMisses >= 2 ? gate.squares : []
  if (question.kind === 'tap') {
    return help === 2 ? [...state.left] : help === 1 ? hintSquares(question, state) : []
  }
  const targets = state.left.filter((square) => state.board[square])
  return help > 0 && !selected ? [...targets, ...hintSquares(question, state)] : targets
}

/** What to think of before a move. */
const AIM_LINES = {
  take: 'kids.ask.take',
  save: 'kids.ask.save',
  check: 'kids.ask.check',
  checkTake: 'kids.ask.checkTake',
  king: 'kids.ask.king',
  kingTake: 'kids.ask.take',
  escape: 'kids.ask.escape',
  best: 'kids.ask.escape',
  mate: 'kids.ask.mate',
} as const satisfies Record<MoveAim, KidLine>

function moveHint(question: Extract<Question, { kind: 'move' }>, selected: Square | null): KidLine {
  const { aim, board } = question
  if (selected) return typeAt(board, selected) === 'k' ? 'kids.hint.king' : 'kids.hint.risky'
  return aim === 'check' || aim === 'checkTake' || aim === 'mate'
    ? 'kids.hint.check'
    : 'kids.hint.piece'
}

/** What the fox says about the question on screen. */
function Words({
  question,
  view,
  help,
  quiz,
  values,
}: {
  question: Question
  view: View
  help: number
  quiz: boolean
  values: boolean
}) {
  const { phase, say, session, selected, play: state } = view
  if (phase === 'right') return <p className="kid-good">{t(say!)}</p>
  if (phase === 'wrong') {
    return (
      <>
        <p className="kid-bad">{t(view.title ?? 'kids.wrong.title')}</p>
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
        ? question.kind === 'tap' && question.sight
          ? 'kids.hint.viewer'
          : question.kind === 'move'
            ? moveHint(question, selected)
            : question.kind === 'tap' || selected
              ? 'kids.hint.ways'
              : 'kids.hint.piece'
        : null
  const main: KidLine =
    say ??
    hint ??
    (question.kind === 'tap'
      ? 'kids.ask.tap'
      : question.kind === 'move'
        ? (question.ask ?? (values ? 'kids.ask.trade' : AIM_LINES[question.aim]))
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
