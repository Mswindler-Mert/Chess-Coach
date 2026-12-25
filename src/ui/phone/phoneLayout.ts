import { useLayoutEffect, useSyncExternalStore } from 'react'
import { setPhoneMode } from '../theme'

/**
 * A phone: touch is the main input and the screen is narrow (or low, when held sideways). A narrow
 * window on a computer and a tablet keep the full site.
 */
export const PHONE_QUERY =
  '(pointer: coarse) and (max-width: 640px), (pointer: coarse) and (max-height: 480px)'

const query = typeof window === 'undefined' ? null : (window.matchMedia?.(PHONE_QUERY) ?? null)

const isPhone = () => query?.matches ?? false

/** Picks the phone's own theme before the first paint. */
export function initPhoneLayout(): void {
  setPhoneMode(isPhone())
}

function subscribe(listener: () => void): () => void {
  query?.addEventListener('change', listener)
  return () => query?.removeEventListener('change', listener)
}

/** Whether to show the phone view. The theme follows it, so the two can never disagree. */
export function usePhoneLayout(): boolean {
  const phone = useSyncExternalStore(subscribe, isPhone, () => false)
  useLayoutEffect(() => setPhoneMode(phone), [phone])
  return phone
}
