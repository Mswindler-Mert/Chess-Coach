import type { Square } from 'chess.js'
import { useEffect, useState } from 'react'
import { attackersOf, attacks, checkArrows, kingOf, waysFrom } from '../../core/kids/attack'
import { castleWays } from '../../core/kids/castle'
import {
  colorAt,
  movesFrom,
  play,
  toFen,
  typeAt,
  type KidMove,
  type Placement,
} from '../../core/kids/board'
import {
  castleThreats,
  hintSquares,
  judgeMove,
  judgeOver,
  judgeTap,
  lookFirst,
  nextMove,
  questionCount,
  rescueBy,
  riskyWays,
  sightOf,
  staleWays,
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
  smallQuestion,
  taskOf,
  type Session,
} from '../../core/kids/session'
import type { KidLine, KidStop, MoveAim } from '../../core/kids/types'
import { t } from '../../i18n'
import { useJournal } from './journal'
import { KidBoard } from './KidBoard'
import { KidButton, PlayFrame, Steps } from './parts'
import { playAnswer } from './sounds'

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
  /** Said before the question itself: this one is smaller, or the whole one again. */
  intro: KidLine | null
  /** Above it, when half of a wrong move was right. */
  title: KidLine | null
  selected: Square | null
  /** The piece that shows where it looks. */
  looking: Square | null
  good: Square | null
  bad: Square | null
  /** How the lynx answers a move, and whether it has done so. */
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

const open = (
  stop: KidStop,
  session: Session,
  serial: number,
  fast: number,
  afterSmall = false,
): View | null => {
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
    intro: smallQuestion(stop, session) ? 'kids.ask.small' : afterSmall ? 'kids.ask.whole' : null,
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
  const journal = useJournal()
  const taskId = view && currentItem(view.session)?.task
  useEffect(() => {
    if (taskId) journal.at(taskId)
  }, [journal, taskId])
  // As text, so that it stays the same from one drawing to the next.
  const show = view && question ? movesToShow(question, view) : ''

  // After a right tap the pieces show why.
  useEffect(() => {
    if (!show) return
    const timers = show
      .split(' ')
      .map((uci, i) =>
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

  // After a wrong move the lynx shows what is wrong with it; in a mate in two it plays in between.
  const reply = view?.reply
  useEffect(() => {
    if (!reply) return
    const timer = window.setTimeout(
      () =>
        setView(
          (v) =>
            v && {
              ...v,
              ...(v.phase === 'ask'
                ? { reply: null, good: null, say: 'kids.ask.finish' as const }
                : { replied: true }),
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
  const small = smallQuestion(stop, session) !== null
  const lastMoveOnly = small && task.kind === 'move' && task.boards.some(({ then }) => then)
  const quiz = session.mode !== 'learn'
  const wrongHelp = helpLevel(session)
  const help = wrongHelp === 0 && session.hinted ? 1 : wrongHelp
  const asking = phase === 'ask' && !view.reply
  const asleep = question.kind === 'move' ? question.asleep : undefined
  const answer = help === 2 && asking ? nextMove(question, view.play) : null

  const take = (verdict: Verdict, square: Square, tried: string = square): boolean => {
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
        ...(verdict.reply ? { say: 'kids.praise.check', good: square, reply: verdict.reply } : {}),
      })
      return true
    }
    const right = verdict.kind === 'right'
    const next = right ? answerRight(stop, session) : answerWrong(stop, session)
    const fast = !right && Date.now() - view.openedAt <= FAST_MS
    onSession(next)
    playAnswer(right)
    if (right) journal.right()
    else {
      journal.wrong(fast, {
        board: toFen(board).split(' ')[0]!,
        move: tried,
        lights: lightsFor(question, view),
        ...('say' in verdict && verdict.say ? { say: verdict.say } : {}),
        serial: item.serial % questionCount(task),
      })
    }
    setView({
      ...view,
      play: verdict.state ?? view.play,
      phase: right ? 'right' : 'wrong',
      next,
      say: verdict.say ?? task.praise,
      title: verdict.kind === 'wrong' ? (verdict.title ?? null) : null,
      selected: null,
      looking: null,
      good: right ? square : null,
      bad: right ? null : square,
      reply: verdict.kind === 'wrong' ? (verdict.reply ?? null) : null,
      fast: fast ? view.fast + 1 : 0,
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
    return take(judgeMove(question, view.play, m), m.to, m.from + m.to)
  }

  const look = (square: Square, say: KidLine = 'kids.ask.looks') => {
    const same = square === looking
    setView({
      ...view,
      selected: null,
      looking: same ? null : square,
      say: same ? null : say,
    })
  }

  const tap = (square: Square) => {
    if (stopAndLook(square)) return
    if (question.kind === 'rescue') {
      if (board[square] === 'bK') {
        const again = square === selected
        const say = again ? null : 'kids.rescue.king'
        setView({ ...view, selected: again ? null : square, looking: null, say })
      } else if (colorAt(board, square) === 'w' && !question.answers.includes(square)) {
        look(square, 'kids.ask.sight')
      } else take(judgeTap(question, view.play, square), square)
    } else if (question.kind === 'castle' && board[square] && board[square] !== 'wK') {
      // King, then rook: the child means to castle, not to answer with the rook.
      const verdict =
        selected && board[square] === 'wR'
          ? judgeMove(question, view.play, { from: selected, to: square })
          : judgeTap(question, view.play, square)
      if (verdict.kind === 'ignore') look(square)
      else take(verdict, square)
    } else if (question.kind === 'tap') {
      const verdict = judgeTap(question, view.play, square)
      if (verdict.kind !== 'ignore') take(verdict, square)
      else if (question.sight && board[square]) look(square, 'kids.ask.sight')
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
    const opened = open(stop, next, view.serial + 1, view.fast, small)
    if (opened) setView(opened)
    else onEnd(next)
  }

  const solved = view.next?.items[session.queue[0]!]?.done ? session.queue[0]! : null
  const sameAgain = task.kind === 'reach' && !task.changes
  const lines = linesFor(question, view, help, quiz, stop.values ?? false)
  const ways = asking ? dotsFor(question, view, help) : []
  const found =
    question.kind === 'tap' ? question.answers.filter((a) => !view.play.left.includes(a)) : []

  return (
    <PlayFrame
      title={lastMoveOnly ? 'kids.task.mate' : task.say}
      turn={view.serial}
      says={lines}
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
                : asking && help === 1 && selected
                  ? redWays(question, board, selected)
                  : []
          }
          arrow={answer}
          threats={threatsFor(question, view)}
          hop={phase === 'right' ? view.good : null}
          onSquare={tap}
          onDrop={move}
          onLift={(square) =>
            question.kind !== 'tap' &&
            question.kind !== 'rescue' &&
            !gate &&
            setView({ ...view, selected: square, looking: null, say: null })
          }
        />
      }
      foot={
        asking ? (
          !gate && (
            <>
              {!quiz && help === 0 && (
                <HintButton
                  key={view.serial}
                  small={question.kind === 'rescue'}
                  onClick={() => {
                    const hinted = markHinted(session)
                    onSession(hinted)
                    journal.hint()
                    setView({ ...view, session: hinted, say: null })
                  }}
                />
              )}
              {question.kind === 'rescue' && (
                <OverButton
                  key={`over-${view.serial}`}
                  ending={question.ending}
                  onClick={() => take(judgeOver(question, view.play), kingOf(board, 'b')!, 'over')}
                />
              )}
            </>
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
      <Words question={question} view={view} lines={lines} />
    </PlayFrame>
  )
}

/**
 * These buttons stand where "Next" stood a moment ago, so they work a little later: a quick second
 * tap must not use up the hint or answer the question.
 */
function useReady(): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), HINT_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [])
  return ready
}

/** "Mate!" or "Stalemate!": there is no way out. */
function OverButton({ ending, onClick }: { ending: 'mate' | 'stalemate'; onClick: () => void }) {
  const ready = useReady()
  return (
    <KidButton main waits={!ready} onClick={onClick}>
      {t(`kids.rescue.button.${ending}`)}
    </KidButton>
  )
}

function HintButton({ small, onClick }: { small: boolean; onClick: () => void }) {
  if (!useReady()) return null
  return (
    <KidButton small={small} onClick={onClick}>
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

/** Moves played after a right answer, like "e2e4 e7e5". */
function movesToShow(question: Question, { phase, good }: View): string {
  if (phase !== 'right') return ''
  if (question.kind === 'tap') return (question.show ?? []).join(' ')
  const way = question.kind === 'rescue' && good ? rescueBy(question.board, good) : null
  return way ? way.from + way.to : ''
}

/** Red arrows: checks, what the lynx does next, and why castling was not possible. */
function threatsFor(question: Question, { play: state, phase, reply, replied, good }: View) {
  if (reply) return replied ? [] : [reply]
  const why = question.kind === 'castle' && phase !== 'ask' && !(good && question.good.length > 0)
  return why ? castleThreats(question.board) : checkArrows(state.board)
}

/** With a hint: where the chosen piece is lost, or where the game would end in a draw. */
function redWays(question: Question, board: Placement, selected: Square): Square[] {
  if (question.kind === 'castle') {
    return castleWays(board)
      .flatMap(({ path }) => [...path])
      .filter((square) => attackersOf(board, square, 'b').length > 0)
  }
  if (question.kind !== 'move' && question.kind !== 'rescue') return []
  const risky = riskyWays(board, selected)
  return question.kind === 'move' && question.aim === 'mate'
    ? [...risky, ...staleWays(board, selected)]
    : risky
}

/** Where the lit ways come from the second mistake (or a hint) on. */
function dotsFor(
  question: Question,
  { play: state, selected, looking }: View,
  help: number,
): Square[] {
  if (question.kind === 'rescue') {
    return looking
      ? sightOf(state.board, looking)
      : help > 0 && selected
        ? waysFrom(state.board, selected)
        : []
  }
  if (question.kind === 'tap') {
    const own =
      looking && colorAt(state.board, looking) === 'w' ? sightOf(state.board, looking) : []
    return help === 1 && !question.sight ? allWays(state.board) : own
  }
  if (question.kind === 'castle') {
    if (!selected || typeAt(state.board, selected) !== 'k') return []
    const sides = castleWays(state.board).map(({ move }) => move.to)
    return [...waysFrom(state.board, selected), ...sides.filter((to) => !state.board[to])]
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
  if (question.kind === 'rescue') {
    if (help === 2 && question.answers.length > 0) return [...question.answers]
    return help > 0 && !selected ? hintSquares(question, state) : []
  }
  if (question.kind === 'castle' && help === 2 && question.spoiler) return [question.spoiler]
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

function moveHint(
  { aim }: Extract<Question, { kind: 'move' }>,
  board: Placement,
  selected: Square | null,
): KidLine {
  if (selected) {
    if (typeAt(board, selected) === 'k') return 'kids.hint.king'
    return aim === 'mate' && staleWays(board, selected).length > 0
      ? 'kids.hint.stale'
      : 'kids.hint.risky'
  }
  return aim === 'check' || aim === 'checkTake' || aim === 'mate'
    ? 'kids.hint.check'
    : 'kids.hint.piece'
}

function hintLine(
  question: Question,
  board: Placement,
  selected: Square | null,
  help: number,
): KidLine {
  switch (question.kind) {
    case 'tap':
      if (help === 2) return 'kids.hint.tap'
      return question.sight ? 'kids.hint.viewer' : 'kids.hint.ways'
    case 'rescue':
      if (help === 2) return question.answers.length > 0 ? 'kids.hint.tap' : 'kids.hint.press'
      return selected ? 'kids.hint.king' : 'kids.hint.kingAround'
    case 'castle':
      if (help < 2) return 'kids.hint.castle'
      return question.spoiler ? 'kids.hint.tap' : 'kids.hint.show'
    case 'move':
      return help === 2 ? 'kids.hint.show' : moveHint(question, board, selected)
    default:
      if (help === 2) return 'kids.hint.show'
      return selected ? 'kids.hint.ways' : 'kids.hint.piece'
  }
}

/** What to think of before the first try. */
function askLine(question: Question, values: boolean): KidLine {
  switch (question.kind) {
    case 'tap':
      return 'kids.ask.tap'
    case 'rescue':
      return question.ending === 'mate' ? 'kids.ask.rescueMate' : 'kids.ask.rescueStalemate'
    case 'move':
      return question.ask ?? (values ? 'kids.ask.trade' : AIM_LINES[question.aim])
    case 'castle':
      return question.ask
    case 'capture':
      return 'kids.ask.start'
    case 'reach':
      return question.goals.some((goal) => question.board[goal])
        ? 'kids.ask.start'
        : 'kids.ask.reach'
  }
}

/** What the fox says about the question right now. */
function linesFor(question: Question, view: View, help: number, quiz: boolean, values: boolean) {
  const { phase, say, session, selected, play: state } = view
  const lines: KidLine[] = []
  if (phase === 'right') lines.push(say!)
  else if (phase === 'wrong') {
    lines.push(view.title ?? 'kids.wrong.title', say!)
    if (quiz) lines.push(session.mode === 'star' ? 'kids.star.failed' : 'kids.quiz.failed')
  } else if (say) lines.push(say)
  else if (help > 0) lines.push(hintLine(question, state.board, selected, help))
  else lines.push(...(view.intro ? [view.intro] : []), askLine(question, values))
  return lines
}

function Words({
  question,
  view: { phase, play: state },
  lines,
}: {
  question: Question
  view: View
  lines: readonly KidLine[]
}) {
  const first = phase === 'right' ? 'kid-good' : phase === 'wrong' ? 'kid-bad' : undefined
  return (
    <>
      {lines.map((line, i) => (
        <p key={line} className={i === 0 ? first : i === 2 ? 'kid-bubble-sub' : undefined}>
          {t(line)}
        </p>
      ))}
      {phase !== 'right' && phase !== 'wrong' && question.kind === 'reach' && (
        <p className="kid-bubble-sub">
          {t('kids.movesLeft', { count: question.limit - state.used })}
        </p>
      )}
    </>
  )
}
