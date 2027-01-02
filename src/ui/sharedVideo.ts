import { sharedVideoId } from '../core/lessons/videos'
import { getLastUsername } from '../db/games'
import { routeHref } from './router'

/**
 * Android's share sheet hands over a YouTube link: to the installed website in its address
 * (`share_target` in `vite.config.ts`), to the APK as a `chesscoach://share` link (`MainActivity`).
 * Opens the request form with the video filled in; other text is ignored.
 */
export async function openSharedVideo(link = window.location.href): Promise<void> {
  const request = sharedVideoId(new URL(link).search)
  if (!request) return
  const username = await getLastUsername()
  // Without an account yet the start page asks for one first.
  const hash = username ? routeHref({ name: 'videos', username, request }) : '#/'
  // Taken out of the address, so a reload does not ask again.
  if (window.location.search) window.history.replaceState(null, '', window.location.pathname)
  window.location.hash = hash
}
