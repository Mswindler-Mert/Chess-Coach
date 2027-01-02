import { useSyncExternalStore } from 'react'
import { codeOf, type Picked } from '../../core/kids/pick'
import { isTrial } from './trial'

/**
 * The one challenge that waits for the child on this device, as its code. A new one takes the place
 * of the old one; it is gone when the child has played it or does not want it.
 */
const STORAGE_KEY = 'chess-coach:kid-challenge'

function readSaved(): string | null {
  if (isTrial()) return null
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null
  } catch {
    return null
  }
}

let waiting = readSaved()
const listeners = new Set<() => void>()

export const useChallenge = (): string | null =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => waiting,
  )

export function setChallenge(next: Picked | null): void {
  waiting = next && codeOf(next)
  if (!isTrial()) {
    try {
      if (waiting) globalThis.localStorage?.setItem(STORAGE_KEY, waiting)
      else globalThis.localStorage?.removeItem(STORAGE_KEY)
    } catch {
      // Not remembered; it still waits until the page is closed.
    }
  }
  listeners.forEach((listener) => listener())
}
