import type { KidStop } from '../types'
import { FOREST } from './forest'
import { MEADOW } from './meadow'
import { MOUNTAIN } from './mountain'
import { RIVER } from './river'

/** Stops that can be played so far; the map shows the rest of the path as well. */
export const KID_STOPS: readonly KidStop[] = [...MEADOW, ...RIVER, ...FOREST, ...MOUNTAIN]

/** Small games that can be played so far. */
export const KID_GAMES: readonly string[] = ['pawn-war', 'collect', 'check-hunt', 'last-chase']

export const stopOf = (id: string): KidStop | undefined => KID_STOPS.find((s) => s.id === id)

/** Whether a place on the map has something to play yet. */
export const isBuilt = (id: string): boolean => KID_GAMES.includes(id) || stopOf(id) !== undefined
