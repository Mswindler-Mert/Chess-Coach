import { KID_PATH } from './path'
import { suggest, type Picked } from './pick'
import type { KidProgressMap } from './progress'
import { stopOf } from './stops'

/** With a single stop behind the child there is nothing old to come back to. */
const ENOUGH = 2

/**
 * A few questions of a stop that is behind the child, to keep it in mind. Stops finished without
 * the second star, where more went wrong, come up twice as often; another `seed` moves on to the
 * next one. Null when there is nothing to practise yet.
 */
export function reviewPick(all: KidProgressMap, seed: number): Picked | null {
  const done = KID_PATH.map(({ id }) => id).filter((id) => stopOf(id) && all[id]?.finishedOn)
  if (done.length < ENOUGH) return null
  const turns = [...done.filter((id) => !all[id]!.secondStar), ...done]
  const stopId = turns[seed % turns.length]!
  return { stopId, questions: suggest(stopId, seed) }
}
