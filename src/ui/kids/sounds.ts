import { useSyncExternalStore } from 'react'
import type { Stars } from '../../core/kids/progress'
import {
  isSoundAwake,
  makeSound,
  setSoundLevel,
  wakeSound,
  type KidSoundKind,
  type SoundKind,
} from '../sound'

/**
 * Pieces, right, wrong and stars. Switched on and off apart from the fox's voice, and apart from the
 * sounds of the grown-up pages.
 */
const STORAGE_KEY = 'chess-coach:kid-sounds'
/** How loud the sounds are while the fox speaks. */
const BEHIND_VOICE = 0.3
/** An answer sounds after the piece that was put down for it. */
const AFTER_MOVE_S = 0.14

function readSaved(): boolean {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

let on = readSaved()
const listeners = new Set<() => void>()

export const useKidSounds = (): boolean =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => on,
  )

export function setKidSounds(next: boolean): void {
  on = next
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, next ? 'on' : 'off')
  } catch {
    // Not remembered; still applies until the page is closed.
  }
  listeners.forEach((listener) => listener())
  // Inside a tap: this wakes the sounds up and lets one be heard, to show that it worked.
  if (next) makeSound('move')
}

/** `delay` in seconds. Nothing is kept for later: a sound that cannot be heard now is dropped. */
export function playKid(kind: SoundKind | KidSoundKind, delay = 0): void {
  if (on && isSoundAwake() && document.visibilityState === 'visible') makeSound(kind, delay)
}

export const playAnswer = (right: boolean): void =>
  playKid(right ? 'correct' : 'softWrong', AFTER_MOVE_S)

/** When each of the three stars comes up, in seconds. */
export const STAR_S = [0.55, 0.8, 1.05] as const

/** The end of a stop: a short tune, then a sound for every star. */
export function playEnd({ first, second, third }: Stars): void {
  playKid('finish')
  ;[first, second, third].forEach((star, i) => star && playKid('star', STAR_S[i]))
}

export const duckSounds = (speaking: boolean): void => setSoundLevel(speaking ? BEHIND_VOICE : 1)

/** Inside a tap. */
export function wakeKidSounds(): void {
  if (on && !isSoundAwake()) wakeSound()
}
