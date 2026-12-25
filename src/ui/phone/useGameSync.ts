import { useCallback, useEffect, useRef, useState } from 'react'
import { setLastUsername, syncUserGames } from '../../db/games'
import type { MessageKey } from '../../i18n'
import { autoAnalyzeAfterSync } from '../background'
import { syncErrorKey } from '../syncError'

/** Coming back to the app after this long looks for new games again. */
const RESYNC_AFTER_MS = 5 * 60 * 1000

export interface GameSync {
  status: 'running' | 'done' | 'error'
  error: MessageKey | null
  refresh: () => void
  /** Calls `listener` after every download, so screens can load again. Stable between renders. */
  subscribe: (listener: () => void) => () => void
}

/** Downloads new games when the phone view opens and when the user comes back to it. */
export function useGameSync(username: string): GameSync {
  const [state, setState] = useState<Pick<GameSync, 'status' | 'error'>>({
    status: 'running',
    error: null,
  })
  const mounted = useRef(true)
  const lastRun = useRef(0)
  const listeners = useRef(new Set<() => void>())

  // State starts as "running", so the first download on mount needs no synchronous setState.
  const run = useCallback(() => {
    lastRun.current = Date.now()
    syncUserGames(username)
      .then(() => setLastUsername(username))
      .then(
        () => null,
        (error: unknown) => syncErrorKey(error, username),
      )
      .then((error) => {
        void autoAnalyzeAfterSync(username)
        if (!mounted.current) return
        setState({ status: error ? 'error' : 'done', error })
        listeners.current.forEach((listener) => listener())
      })
  }, [username])

  const refresh = useCallback(() => {
    setState({ status: 'running', error: null })
    run()
  }, [run])

  useEffect(() => {
    mounted.current = true
    run()
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastRun.current > RESYNC_AFTER_MS) refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      mounted.current = false
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [run, refresh])

  const subscribe = useCallback((listener: () => void) => {
    const all = listeners.current
    all.add(listener)
    return () => all.delete(listener)
  }, [])

  return { ...state, refresh, subscribe }
}
