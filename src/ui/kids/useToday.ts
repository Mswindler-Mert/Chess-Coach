import { useSyncExternalStore } from 'react'
import { dayKey } from '../../core/training/daily'

export const today = (): string => dayKey(new Date())

const subscribe = (onChange: () => void) => {
  document.addEventListener('visibilitychange', onChange)
  return () => document.removeEventListener('visibilitychange', onChange)
}

/** The local day; looked up again when a tablet that slept over night is opened. */
export const useToday = (): string => useSyncExternalStore(subscribe, today)
