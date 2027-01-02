import type { Color, Square } from 'chess.js'
import type { KidMove, Placement } from './board'

/** What every small game against the lynx has in common. The child plays white and starts. */
export interface GameState {
  board: Placement
  turn: Color
  result: 'white' | 'black' | 'draw' | null
}

export interface KidGame<S extends GameState = GameState> {
  start: () => S
  /** Moves of the side whose turn it is. */
  moves: (state: S) => KidMove[]
  play: (state: S, move: KidMove) => S
  lynx: (state: S, random: () => number) => KidMove | null
  /** Squares where the piece on `from` would be lost: the lantern of the second round. */
  risky: (state: S, from: Square) => Square[]
}

/** A random element; the first one when `random` misbehaves. */
export const pick = <T>(list: readonly T[], random: () => number): T | null =>
  list[Math.floor(random() * list.length)] ?? list[0] ?? null
