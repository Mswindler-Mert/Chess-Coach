import { nodeOf, KID_PATH, type NodeId } from './path'
import type { KidProgressMap } from './progress'
import { questionCount } from './question'
import type { Session } from './session'
import { stopOf } from './stops'

/**
 * A few questions of one stop, written as a short code such as "6-52-31": the number of the stop,
 * then the task and its position, each as one digit. It goes into links, so there is nothing in it
 * but these numbers, and whatever does not exist is left out without a word.
 */
export interface Picked {
  stopId: NodeId
  questions: readonly PickedQuestion[]
}

export interface PickedQuestion {
  task: string
  /** Which position of the task. */
  serial: number
}

export const MAX_PICKED = 3

export function codeOf({ stopId, questions }: Picked): string {
  const stop = stopOf(stopId)
  const parts = questions.slice(0, MAX_PICKED).flatMap(({ task, serial }) => {
    const at = stop?.tasks.findIndex(({ id }) => id === task) ?? -1
    return at < 0 ? [] : [`${at + 1}${(serial % questionCount(stop!.tasks[at]!)) + 1}`]
  })
  return [nodeOf(stopId)!.no, ...parts].join('-')
}

/** Reads a code; null when not a single question of it exists. */
export function readCode(code: string): Picked | null {
  const [no, ...parts] = code
    .trim()
    .slice(0, 40)
    .split(/[-\s]+/)
  const node = KID_PATH.find((n) => n.no !== null && String(n.no) === no)
  const stop = node && stopOf(node.id)
  if (!stop) return null
  const found = parts.flatMap((part): PickedQuestion[] => {
    if (!/^[1-9]{2}$/.test(part)) return []
    const task = stop.tasks[Number(part[0]) - 1]
    const serial = Number(part[1]) - 1
    return task && serial < questionCount(task) ? [{ task: task.id, serial }] : []
  })
  // One position of a task is enough.
  const questions = found.filter((q, i) => found.findIndex(({ task }) => task === q.task) === i)
  return questions.length > 0
    ? { stopId: node.id, questions: questions.slice(0, MAX_PICKED) }
    : null
}

/** The picked questions as a lesson of their own. */
export const pickedSession = (questions: readonly PickedQuestion[]): Session => ({
  mode: 'learn',
  items: questions.map(({ task, serial }) => ({
    task,
    serial,
    first: null,
    returned: 0,
    done: false,
  })),
  queue: questions.map((_, i) => i),
  wrongs: 0,
  streak: 0,
  need: 1,
  hinted: false,
  failed: false,
})

/** Three questions of a stop to send; another `seed` gives others. */
export function suggest(stopId: NodeId, seed: number): PickedQuestion[] {
  const tasks = stopOf(stopId)?.tasks ?? []
  return Array.from({ length: Math.min(MAX_PICKED, tasks.length) }, (_, i) => {
    const task = tasks[(seed * MAX_PICKED + i) % tasks.length]!
    // Not the position of the lesson itself, which the child may know by heart.
    return { task: task.id, serial: 1 + ((seed + i) % (questionCount(task) - 1)) }
  })
}

/** Stops with lessons that the child has opened. */
export const openedStops = (all: KidProgressMap): NodeId[] =>
  KID_PATH.filter(({ id }) => stopOf(id) && (all[id]?.startedOn || all[id]?.finishedOn)).map(
    ({ id }) => id,
  )

/** A challenge from a link or a code; null when it is nothing for this child. */
export function readChallenge(all: KidProgressMap, code: string): Picked | null {
  const picked = readCode(code)
  return picked && openedStops(all).includes(picked.stopId) ? picked : null
}
