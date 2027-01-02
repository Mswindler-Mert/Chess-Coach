import { dayKey } from '../training/daily'

/**
 * What happened during each visit to a stop or small game, for the grown-up's page. Kept on this
 * device only. What a child has reached is in `progress.ts`; here is how it went.
 */

export type GameResult = 'won' | 'lost' | 'draw'

/** One wrong answer. */
export interface WrongTry {
  /** The pieces before the move, as in a FEN. */
  board: string
  /** "a1a7", the tapped square, or `over` for the button "no way out". */
  move: string
  /** Squares that shone as goals. */
  lights: readonly string[]
  /** What the fox said about it, as the id of the text. */
  say?: string
  /** Which position of the task it was. */
  serial?: number
  /** Came too soon to have looked. */
  fast?: boolean
}

/** How one question went. Positions of the same task are counted together. */
export interface QuestionNote {
  /** Task id, such as "13.2", or `setup-1` for a round of setting up the army. */
  id: string
  wrongs: number
  /** Wrong answers that came too soon to have looked. */
  fast: number
  hints: number
  right: boolean
  /** Played time until the first answer. */
  firstMs: number | null
  tries: WrongTry[]
}

export interface Visit {
  id: string
  stopId: string
  startedAt: number
  /** The last sign of life. */
  endedAt: number
  /** Without the time the app was hidden or nobody touched it. */
  playedMs: number
  /** How often nobody touched it for longer than `IDLE_MS`. */
  lulls: number
  kind: 'learn' | 'star' | 'game'
  /** The place was finished before; the child came back on its own. */
  replay: boolean
  /** "I know this" was tried. */
  skip: boolean
  /** Brought to its end. Otherwise `at` says where the child was. */
  done: boolean
  /** A question id, `watch`, `explore` or `game`; null while nothing has begun. */
  at: string | null
  /** The most wrong answers in a row that came too fast. */
  fastRun: number
  questions: QuestionNote[]
  /** One per round of a small game. */
  results: GameResult[]
  lights: number
  undos: number
}

/** After a minute without a touch the clock stops. */
export const IDLE_MS = 60_000
/** Oldest visits go first; this many last for months and stay around a megabyte. */
export const MAX_VISITS = 400
const MAX_TRIES = 3

/** A visit under way. Plain data; every function below returns a new one. */
export interface Log {
  visit: Visit
  /** The last touch; null while the app is hidden. */
  touchedAt: number | null
  /** `playedMs` when the question came on screen. */
  askedMs: number
  /** Too-fast wrong answers in a row, right now. */
  run: number
}

export const openLog = (
  stopId: string,
  kind: Visit['kind'],
  replay: boolean,
  now: number,
): Log => ({
  visit: {
    id: `${stopId}:${now}`,
    stopId,
    startedAt: now,
    endedAt: now,
    playedMs: 0,
    lulls: 0,
    kind,
    replay,
    skip: false,
    done: false,
    at: null,
    fastRun: 0,
    questions: [],
    results: [],
    lights: 0,
    undos: 0,
  },
  touchedAt: now,
  askedMs: 0,
  run: 0,
})

const change = (log: Log, visit: Partial<Visit>): Log => ({
  ...log,
  visit: { ...log.visit, ...visit },
})

/** The child touched the screen, or something happened that shows it is there. */
export function touch(log: Log, now: number): Log {
  if (log.touchedAt === null) return { ...log, touchedAt: now }
  const gap = Math.max(0, now - log.touchedAt)
  return {
    ...change(log, {
      endedAt: now,
      playedMs: log.visit.playedMs + Math.min(gap, IDLE_MS),
      lulls: log.visit.lulls + (gap > IDLE_MS ? 1 : 0),
    }),
    touchedAt: now,
  }
}

/** The app went to the background or the screen was left. */
export const rest = (log: Log, now: number): Log =>
  log.touchedAt === null ? log : { ...touch(log, now), touchedAt: null }

/** A part of the lesson, a question or a game comes on screen. */
export function goTo(log: Log, at: string, now: number): Log {
  const next = touch(log, now)
  return { ...change(next, { at, done: false }), askedMs: next.visit.playedMs }
}

const withNote = (log: Log, edit: (note: QuestionNote) => QuestionNote): Log => {
  const { at, questions } = log.visit
  if (at === null) return log
  const known = questions.find((q) => q.id === at)
  const note = edit(
    known ?? { id: at, wrongs: 0, fast: 0, hints: 0, right: false, firstMs: null, tries: [] },
  )
  return change(log, {
    questions: known ? questions.map((q) => (q === known ? note : q)) : [...questions, note],
  })
}

/** A fast answer says little, so it makes room for a slow one. */
function withTry(tries: readonly WrongTry[], tried: WrongTry): WrongTry[] {
  if (tries.length < MAX_TRIES) return [...tries, tried]
  const fast = tried.fast ? -1 : tries.findIndex((old) => old.fast)
  return fast < 0 ? [...tries] : [...tries.filter((_, i) => i !== fast), tried]
}

const firstAnswer = (note: QuestionNote, log: Log): number =>
  note.firstMs ?? log.visit.playedMs - log.askedMs

export function markRight(log: Log, now: number): Log {
  const next = touch(log, now)
  return {
    ...withNote(next, (note) => ({ ...note, right: true, firstMs: firstAnswer(note, next) })),
    run: 0,
  }
}

export function markWrong(log: Log, now: number, fast: boolean, tried?: WrongTry): Log {
  const next = touch(log, now)
  const run = fast ? next.run + 1 : 0
  const noted = withNote(next, (note) => ({
    ...note,
    wrongs: note.wrongs + 1,
    fast: note.fast + (fast ? 1 : 0),
    firstMs: firstAnswer(note, next),
    tries: tried ? withTry(note.tries, fast ? { ...tried, fast } : tried) : note.tries,
  }))
  return { ...change(noted, { fastRun: Math.max(noted.visit.fastRun, run) }), run }
}

export const markHint = (log: Log, now: number): Log =>
  withNote(touch(log, now), (note) => ({ ...note, hints: note.hints + 1 }))

export const markSkip = (log: Log): Log => change(log, { skip: true })

export const markLight = (log: Log): Log => change(log, { lights: log.visit.lights + 1 })

export const markUndo = (log: Log): Log => change(log, { undos: log.visit.undos + 1 })

/** The stop or the whole game is over. */
export const finish = (log: Log, now: number): Log => change(touch(log, now), { done: true })

/** A round of a game is over; `last` when the child need not play another one. */
export const markResult = (log: Log, now: number, result: GameResult, last: boolean): Log =>
  change(touch(log, now), { results: [...log.visit.results, result], done: last })

/** The days somebody really played. */
export const daysOf = (visits: readonly Visit[]): number =>
  new Set(visits.map((v) => dayKey(new Date(v.startedAt)))).size

/** The newest visits, oldest first. */
export const newest = (visits: readonly Visit[]): Visit[] =>
  visits.toSorted((a, b) => a.startedAt - b.startedAt).slice(-MAX_VISITS)

/** Visits from two devices; of the same one, the longer story counts. */
export function mergeVisits(here: readonly Visit[], other: readonly Visit[]): Visit[] {
  const merged = new Map(here.map((v) => [v.id, v]))
  for (const visit of other) {
    const known = merged.get(visit.id)
    if (!known || visit.endedAt > known.endedAt) merged.set(visit.id, visit)
  }
  return newest([...merged.values()])
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
const isCount = (v: unknown): v is number => isAmount(v) && Number.isInteger(v)
const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w.:-]{1,60}$/.test(v)
const isResult = (v: unknown): v is GameResult => v === 'won' || v === 'lost' || v === 'draw'
const isBoard = (v: unknown): v is string =>
  typeof v === 'string' && /^([1-8KQRBNPkqrbnp]{1,8}\/){7}[1-8KQRBNPkqrbnp]{1,8}$/.test(v)
const isLights = (v: unknown): v is string[] =>
  Array.isArray(v) &&
  v.length <= 8 &&
  v.every((s) => typeof s === 'string' && /^[a-h][1-8]$/.test(s))
const isMove = (v: unknown): v is string =>
  typeof v === 'string' && /^(over|([a-h][1-8]){1,2})$/.test(v)

function readNote(v: unknown): QuestionNote | null {
  if (
    !isObject(v) ||
    !isId(v.id) ||
    !isCount(v.wrongs) ||
    !isCount(v.fast) ||
    !isCount(v.hints) ||
    typeof v.right !== 'boolean' ||
    !(v.firstMs === null || isAmount(v.firstMs)) ||
    !Array.isArray(v.tries) ||
    v.tries.length > MAX_TRIES
  ) {
    return null
  }
  const tries: WrongTry[] = []
  for (const tried of v.tries as unknown[]) {
    if (!isObject(tried) || !isBoard(tried.board) || !isMove(tried.move)) return null
    if (!isLights(tried.lights)) return null
    const { board, move, lights, say, serial, fast } = tried
    tries.push({
      board,
      move,
      lights,
      ...(isId(say) ? { say } : {}),
      ...(isCount(serial) ? { serial } : {}),
      ...(fast === true ? { fast } : {}),
    })
  }
  const { id, wrongs, fast, hints, right, firstMs } = v
  return { id, wrongs, fast, hints, right, firstMs, tries }
}

/** Checks one visit of a backup file and keeps only what belongs in it. */
export function readVisit(v: unknown): Visit | null {
  if (
    !isObject(v) ||
    !isId(v.id) ||
    !isId(v.stopId) ||
    !isAmount(v.startedAt) ||
    !isAmount(v.endedAt) ||
    !isAmount(v.playedMs) ||
    !isCount(v.lulls) ||
    !(v.kind === 'learn' || v.kind === 'star' || v.kind === 'game') ||
    typeof v.replay !== 'boolean' ||
    typeof v.skip !== 'boolean' ||
    typeof v.done !== 'boolean' ||
    !(v.at === null || isId(v.at)) ||
    !isCount(v.fastRun) ||
    !Array.isArray(v.questions) ||
    !Array.isArray(v.results) ||
    !v.results.every(isResult) ||
    !isCount(v.lights) ||
    !isCount(v.undos)
  ) {
    return null
  }
  const questions: QuestionNote[] = []
  for (const entry of v.questions as unknown[]) {
    const note = readNote(entry)
    if (!note) return null
    questions.push(note)
  }
  return {
    id: v.id,
    stopId: v.stopId,
    startedAt: v.startedAt,
    endedAt: v.endedAt,
    playedMs: v.playedMs,
    lulls: v.lulls,
    kind: v.kind,
    replay: v.replay,
    skip: v.skip,
    done: v.done,
    at: v.at,
    fastRun: v.fastRun,
    questions,
    results: v.results,
    lights: v.lights,
    undos: v.undos,
  }
}
