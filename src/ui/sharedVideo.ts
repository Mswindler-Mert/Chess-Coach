import { sharedVideoId } from '../core/lessons/videos'
import { getLastUsername } from '../db/games'
import { routeHref } from './router'

/**
 * Android's share sheet opens the installed app with the YouTube link in the address
 * (`share_target` in `vite.config.ts`). Takes it out, so a reload does not ask again, and opens the
 * request form with the video filled in.
 */
export async function openSharedVideo(): Promise<void> {
  const { search, pathname } = window.location
  const request = sharedVideoId(search)
  if (!request) return
  const username = await getLastUsername()
  // Without an account yet the start page asks for one first.
  const hash = username ? routeHref({ name: 'videos', username, request }) : '#/'
  window.history.replaceState(null, '', pathname)
  window.location.hash = hash
}
