import { useEffect, useState } from 'react'

/** Between a screen coming up and a button on it taking a press. */
const READY_MS = 1500

/**
 * For buttons that stand where another one stood a moment ago: they work a little later, so that a
 * quick second tap does not press them as well.
 */
export function useReady(): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), READY_MS)
    return () => window.clearTimeout(timer)
  }, [])
  return ready
}
