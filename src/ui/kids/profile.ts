/**
 * Who used this device last. A child who opens the app again lands in the kids mode without having
 * to find the way through the grown-up pages.
 */
const STORAGE_KEY = 'chess-coach:profile'

export function rememberKids(on: boolean): void {
  try {
    if (on) globalThis.localStorage?.setItem(STORAGE_KEY, 'kids')
    else globalThis.localStorage?.removeItem(STORAGE_KEY)
  } catch {
    // Storage blocked: the app simply opens on its home page.
  }
}

const isKids = (): boolean => {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) === 'kids'
  } catch {
    return false
  }
}

/** Before the first render: a plain start goes to the last profile, a link goes where it points. */
export function openLastProfile(): void {
  const { hash, search } = window.location
  if (search || (hash && hash !== '#' && hash !== '#/')) return
  if (isKids()) window.history.replaceState(window.history.state, '', '#/kids')
}
