import { useSyncExternalStore } from 'react'

const query = () => window.matchMedia('(prefers-reduced-motion: reduce)')

const subscribe = (onChange: () => void) => {
  const media = query()
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

/** Whether the device asks for less movement. */
export const useReducedMotion = (): boolean =>
  useSyncExternalStore(subscribe, () => query().matches)
