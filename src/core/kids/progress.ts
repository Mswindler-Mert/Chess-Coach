import type { Match } from './match'
import { KID_PATH, type NodeId, type PathNode } from './path'
import type { Session } from './session'
import type { SetupRound } from './setup'

/** The short first game ("what is chess?") is stored like a stop but is not on the map. */
export const INTRO_ID = 'intro'

/** New stops a child can open in one day; after that the fox makes camp. */
export const NEW_STOPS_PER_DAY = 3

export interface LessonSave {
  phase: 'setup' | 'watch' | 'explore' | 'tasks'
  session: Session
  /** Setting up the army: the round to go on with. */
  round?: SetupRound
}

/** The first real game, left in the middle. */
export interface MatchSave {
  phase: 'match'
  match: Match
}

export type KidSave = LessonSave | MatchSave

/** What is stored about one stop or small game. Days are local "YYYY-MM-DD" keys. */
export interface KidProgress {
  stopId: string
  startedOn: string | null
  finishedOn: string | null
  /** Enough questions solved at the first try. */
  secondStar: boolean
  thirdStarOn: string | null
  /** Last day the third star / the skip quiz was tried; each can be tried once a day. */
  starTriedOn: string | null
  skipTriedOn: string | null
  /** Rounds of a small game played without a win so far. */
  lostRounds: number
  /** An unfinished visit, so a reload goes on where the child was. Not part of backups. */
  save: KidSave | null
  updatedAt: number
}

export type KidProgressMap = Readonly<Record<string, KidProgress>>

export const newProgress = (stopId: string): KidProgress => ({
  stopId,
  startedOn: null,
  finishedOn: null,
  secondStar: false,
  thirdStarOn: null,
  starTriedOn: null,
  skipTriedOn: null,
  lostRounds: 0,
  save: null,
  updatedAt: 0,
})

/**
 * Every place finished on `day` with its first star: for looking around in the whole journey without
 * playing it. Not for the child's own record.
 */
export const everythingOpen = (day: string): KidProgress[] =>
  [INTRO_ID, ...KID_PATH.map((n) => n.id)].map((id) => ({
    ...newProgress(id),
    startedOn: day,
    finishedOn: day,
  }))

export interface Stars {
  first: boolean
  second: boolean
  third: boolean
}

export function starsOf(progress: KidProgress | undefined): Stars {
  const first = Boolean(progress?.finishedOn)
  return {
    first,
    second: first && Boolean(progress?.secondStar),
    third: first && Boolean(progress?.thirdStarOn),
  }
}

export const starCount = ({ first, second, third }: Stars): number =>
  Number(first) + Number(second) + Number(third)

/** Stars of all numbered stops; the small games give none. */
export const totalStars = (all: KidProgressMap): number =>
  KID_PATH.filter((n) => n.no !== null).reduce((sum, n) => sum + starCount(starsOf(all[n.id])), 0)

/** The first place on the path that is not finished; null when the child has reached the end. */
export const nextNode = (all: KidProgressMap): (PathNode & { id: NodeId }) | null =>
  KID_PATH.find((n) => !all[n.id]?.finishedOn) ?? null

export type NodeState = 'done' | 'current' | 'locked'

export function nodeState(all: KidProgressMap, id: string): NodeState {
  if (all[id]?.finishedOn) return 'done'
  return nextNode(all)?.id === id ? 'current' : 'locked'
}

/** Numbered stops opened for the first time on `today`. */
export const startedToday = (all: KidProgressMap, today: string): number =>
  KID_PATH.filter((n) => n.no !== null && all[n.id]?.startedOn === today).length

/** Whether opening this place has to wait until tomorrow. Only brand-new stops ever wait. */
export function isCamping(all: KidProgressMap, id: string, today: string): boolean {
  const node = KID_PATH.find((n) => n.id === id)
  if (!node || node.no === null || all[id]?.startedOn) return false
  return startedToday(all, today) >= NEW_STOPS_PER_DAY
}

/** The third star: on a later day than the stop itself, and one try per day. */
export type ThirdStar = 'earned' | 'open' | 'tomorrow' | 'none'

export function thirdStar(progress: KidProgress | undefined, today: string): ThirdStar {
  if (!progress?.finishedOn) return 'none'
  if (progress.thirdStarOn) return 'earned'
  return progress.finishedOn < today && progress.starTriedOn !== today ? 'open' : 'tomorrow'
}

export const canSkip = (progress: KidProgress | undefined, today: string): boolean =>
  !progress?.finishedOn && progress?.skipTriedOn !== today

const started = (p: KidProgress, today: string): KidProgress =>
  p.startedOn ? p : { ...p, startedOn: today }

/** The child opened the stop. */
export const withStart = started

export function withSave(p: KidProgress, save: KidSave | null, today: string): KidProgress {
  return { ...started(p, today), save }
}

/** The stop is finished. Playing it again can add the second star but never takes one away. */
export function withFinish(p: KidProgress, secondStar: boolean, today: string): KidProgress {
  return {
    ...started(p, today),
    finishedOn: p.finishedOn ?? today,
    secondStar: p.secondStar || secondStar,
    save: null,
  }
}

export const withSkipTry = (p: KidProgress, today: string): KidProgress => ({
  ...started(p, today),
  skipTriedOn: today,
})

export const withStarTry = (p: KidProgress, won: boolean, today: string): KidProgress => ({
  ...p,
  starTriedOn: today,
  thirdStarOn: p.thirdStarOn ?? (won ? today : null),
})

/** Small games: a win finishes them, and so does the second round whatever its result. */
export function withRound(p: KidProgress, won: boolean, today: string): KidProgress {
  if (p.finishedOn) return p
  const lostRounds = won ? p.lostRounds : p.lostRounds + 1
  return won || lostRounds >= 2
    ? { ...withFinish(p, false, today), lostRounds: 0 }
    : { ...started(p, today), lostRounds }
}

/**
 * The first real game ends the journey whatever its result. A win gives the second star, another win
 * the third.
 */
export const withMatch = (p: KidProgress, won: boolean, today: string): KidProgress => ({
  ...withFinish(p, won, today),
  thirdStarOn: p.thirdStarOn ?? (won && p.secondStar ? today : null),
})

const DAY = /^\d{4}-\d{2}-\d{2}$/
const isDay = (v: unknown): v is string | null =>
  v === null || (typeof v === 'string' && DAY.test(v))

/** Checks one record of a backup file and keeps only what belongs in it. */
export function readKidProgress(v: unknown): KidProgress | null {
  if (typeof v !== 'object' || v === null) return null
  const p = v as Partial<Record<keyof KidProgress, unknown>>
  if (
    typeof p.stopId !== 'string' ||
    !isDay(p.startedOn) ||
    !isDay(p.finishedOn) ||
    typeof p.secondStar !== 'boolean' ||
    !isDay(p.thirdStarOn) ||
    !isDay(p.starTriedOn) ||
    !isDay(p.skipTriedOn) ||
    typeof p.lostRounds !== 'number' ||
    !Number.isInteger(p.lostRounds) ||
    p.lostRounds < 0 ||
    typeof p.updatedAt !== 'number' ||
    !Number.isFinite(p.updatedAt)
  ) {
    return null
  }
  return {
    stopId: p.stopId,
    startedOn: p.startedOn,
    finishedOn: p.finishedOn,
    secondStar: p.secondStar,
    thirdStarOn: p.thirdStarOn,
    starTriedOn: p.starTriedOn,
    skipTriedOn: p.skipTriedOn,
    lostRounds: p.lostRounds,
    save: null,
    updatedAt: p.updatedAt,
  }
}

const earlier = (a: string | null, b: string | null) =>
  a === null ? b : b === null ? a : a < b ? a : b
const later = (a: string | null, b: string | null) =>
  a === null ? b : b === null ? a : a > b ? a : b

/** Progress from two devices: everything earned on either one counts. */
export function mergeKidProgress(here: KidProgress, other: KidProgress): KidProgress {
  const finishedOn = earlier(here.finishedOn, other.finishedOn)
  return {
    stopId: here.stopId,
    startedOn: earlier(here.startedOn, other.startedOn),
    finishedOn,
    secondStar: here.secondStar || other.secondStar,
    thirdStarOn: earlier(here.thirdStarOn, other.thirdStarOn),
    starTriedOn: later(here.starTriedOn, other.starTriedOn),
    skipTriedOn: later(here.skipTriedOn, other.skipTriedOn),
    lostRounds: finishedOn ? 0 : Math.max(here.lostRounds, other.lostRounds),
    save: here.save,
    updatedAt: Math.max(here.updatedAt, other.updatedAt),
  }
}
