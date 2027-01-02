import { wayMoves } from './attack'
import { colorAt, legalMoves, type KidMove } from './board'
import { questionCount, questionOf, type Question } from './question'
import { shrink } from './shrink'
import type { KidStop, KidTask } from './types'

/** `learn`: the whole stop. `skip`: "I know this" in three questions. `star`: two for the third star. */
export type SessionMode = 'learn' | 'skip' | 'star'

/** 0: nothing. 1: the pieces' ways light up. 2: the right move is shown. */
export type HelpLevel = 0 | 1 | 2

export interface SessionItem {
  task: string
  /** Which position of the task comes next. */
  serial: number
  /** Solved at the first try without a hint; null until that is decided. */
  first: boolean | null
  /** How often it was shown the answer and sent to the end of the line. */
  returned: number
  /**
   * Set when it comes back after the answer was shown: first the same idea in a small position. How
   * many small ones were wrong; gone once the whole question is due.
   */
  small?: number
  done: boolean
}

/** Progress through the questions of a stop. Plain data, so it can be stored between visits. */
export interface Session {
  mode: SessionMode
  items: SessionItem[]
  /** Indexes into `items`, the current one first. Empty when the stop is finished. */
  queue: number[]
  wrongs: number
  /** Right answers in a row, and how many are needed. */
  streak: number
  need: number
  hinted: boolean
  /** A missed question in a mode without second chances. */
  failed: boolean
}

/** A question whose answer was shown comes back once; after that the child moves on. */
const MAX_RETURNS = 2
/** After this many small questions the whole one comes, solved or not. */
const MAX_SMALL = 2
/** From this many possible moves on, guessing is hopeless and one right answer is enough. */
const MANY_MOVES = 20

export const taskOf = (stop: KidStop, id: string): KidTask => {
  const task = stop.tasks.find((t) => t.id === id)
  if (!task) throw new Error(`No task ${id} in ${stop.id}`)
  return task
}

/** `seed` varies the positions of a repeated quiz; any whole number works. */
export function startSession(stop: KidStop, mode: SessionMode, seed = 0): Session {
  const ids =
    mode === 'learn'
      ? stop.tasks.map((t) => t.id)
      : mode === 'skip'
        ? [...stop.quiz]
        : stop.quiz.filter((_, i) => i !== seed % stop.quiz.length)
  const items = ids.map((task): SessionItem => {
    // The lesson starts with the first position; quizzes only use the others.
    const others = questionCount(taskOf(stop, task)) - 1
    return {
      task,
      serial: mode === 'learn' ? 0 : 1 + (seed % others),
      first: null,
      returned: 0,
      done: false,
    }
  })
  return {
    mode,
    items,
    queue: items.map((_, i) => i),
    wrongs: 0,
    streak: 0,
    need: 1,
    hinted: false,
    failed: false,
  }
}

export const currentItem = (session: Session): SessionItem | null =>
  session.failed ? null : (session.items[session.queue[0] ?? -1] ?? null)

/** The small question that comes before the whole one, if there is one now. */
export function smallQuestion(stop: KidStop, session: Session): Question | null {
  const item = currentItem(session)
  if (item?.small === undefined || item.small >= MAX_SMALL) return null
  return shrink(questionOf(taskOf(stop, item.task), item.serial))
}

export function currentQuestion(stop: KidStop, session: Session): Question | null {
  const item = currentItem(session)
  if (!item) return null
  return smallQuestion(stop, session) ?? questionOf(taskOf(stop, item.task), item.serial)
}

export const isFinished = (session: Session): boolean =>
  !session.failed && session.queue.length === 0

export const helpLevel = (session: Session): HelpLevel =>
  session.wrongs >= 3 ? 2 : session.wrongs === 2 ? 1 : 0

/** A walk starts over on the same board; a choice gets new positions so the answer cannot be kept. */
const keepsBoard = (task: KidTask) => task.kind === 'reach' && !task.changes

/** Among how many moves the only right one hides; 0 when there are several right ones. */
function choicesOf(question: Question): number {
  if (question.kind !== 'capture' && question.kind !== 'move') return 0
  if (question.good.length !== 1) return 0
  const takes = (m: KidMove) => colorAt(question.board, m.to) === 'b'
  if (question.kind === 'capture') return legalMoves(question.board).filter(takes).length
  const moves = wayMoves(question.board, 'w').filter((m) => !question.asleep?.includes(m.from))
  // Moves that take nothing are free to try here, so they do not make guessing harder.
  return question.aim === 'take' || question.aim === 'kingTake'
    ? moves.filter(takes).length
    : moves.length
}

function neededAfterMiss(task: KidTask, question: Question): number {
  if (keepsBoard(task)) return 1
  return choicesOf(question) > MANY_MOVES ? 1 : 2
}

const fresh = { wrongs: 0, streak: 0, need: 1, hinted: false }

/** Replaces the current item and drops it from the front of the line. */
function advance(session: Session, item: SessionItem, back: boolean): Session {
  const [index, ...rest] = session.queue as [number, ...number[]]
  return {
    ...session,
    ...fresh,
    items: session.items.map((old, i) => (i === index ? item : old)),
    queue: back ? [...rest, index] : rest,
  }
}

/** The same question again, or a small one before it: nothing that happened so far counts. */
const replaced = (session: Session, item: SessionItem): Session => ({
  ...session,
  ...fresh,
  items: session.items.map((old, i) => (i === session.queue[0] ? item : old)),
})

/** The child solved the position on screen. */
export function answerRight(stop: KidStop, session: Session): Session {
  const item = currentItem(session)
  if (!item) return session
  if (smallQuestion(stop, session)) {
    const { small: _solved, ...whole } = item
    return replaced(session, whole)
  }
  const first = item.first ?? (session.wrongs === 0 && !session.hinted)
  if (helpLevel(session) === 2) {
    const returned = item.returned + 1
    const back = returned < MAX_RETURNS
    return advance(
      session,
      {
        ...item,
        first: false,
        returned,
        serial: item.serial + 1,
        done: !back,
        ...(back ? { small: 0 } : {}),
      },
      back,
    )
  }
  const streak = session.streak + 1
  if (streak < session.need) {
    const next = { ...item, first, serial: item.serial + 1 }
    return {
      ...session,
      streak,
      items: session.items.map((old, i) => (i === session.queue[0] ? next : old)),
    }
  }
  return advance(session, { ...item, first, done: true }, false)
}

/** The child got the position on screen wrong. */
export function answerWrong(stop: KidStop, session: Session): Session {
  const item = currentItem(session)
  if (!item) return session
  if (smallQuestion(stop, session)) {
    return replaced(session, { ...item, small: item.small! + 1, serial: item.serial + 1 })
  }
  const task = taskOf(stop, item.task)
  // Whoever is at the whole question stays there.
  const { small: _past, ...whole } = item
  const next: SessionItem = {
    ...whole,
    first: false,
    serial: keepsBoard(task) ? item.serial : item.serial + 1,
  }
  return {
    ...session,
    items: session.items.map((old, i) => (i === session.queue[0] ? next : old)),
    wrongs: session.wrongs + 1,
    streak: 0,
    need: neededAfterMiss(task, questionOf(task, item.serial)),
    failed: session.mode !== 'learn',
  }
}

/** A hint costs nothing but the "first try" mark. */
export const markHinted = (session: Session): Session => ({ ...session, hinted: true })

export const firstTries = (session: Session): number =>
  session.items.filter((item) => item.first).length

/** The second star: at least 60% of the questions at the first try (3 of 5, 4 of 6, 5 of 7 or 8). */
export const earnsSecondStar = (session: Session): boolean =>
  firstTries(session) >= Math.ceil((session.items.length * 6) / 10)

/** Whether a stored session still belongs to this version of the stop. */
export function fitsStop(stop: KidStop, session: Session): boolean {
  return (
    session.mode === 'learn' &&
    session.items.length === stop.tasks.length &&
    session.items.every((item, i) => item.task === stop.tasks[i]!.id) &&
    session.queue.every((i) => i in session.items) &&
    session.items.every(({ small = 0 }) => Number.isInteger(small) && small >= 0)
  )
}
