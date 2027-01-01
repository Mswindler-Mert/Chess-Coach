import { KID_GAMES } from '../../core/kids/stops'
import type { Route } from '../router'

/** The screen of a place on the map. */
export const placeRoute = (id: string): Route => ({
  name: 'kids',
  view: KID_GAMES.includes(id) ? 'game' : 'stop',
  id,
})
