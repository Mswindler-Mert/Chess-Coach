import {
  createCrossTabBus,
  DEFAULT_CHANNEL_NAME,
  type CrossTabMessage,
} from '../core/util/crossTab'
import { clearPageCaches } from '../ui/pageCache'
import { analysisStore } from './analysisStore'
import { derived } from './derived'
import { db } from './schema'
import { trainingResolver } from './training'

type GamesInvalidator = (username?: string) => void

export interface RunnerSyncHooks {
  notifyExternalChange: (options?: { immediate?: boolean }) => void
  flushExternalChanges: () => void
}

let gamesInvalidator: GamesInvalidator | null = null
let runnerHooks: RunnerSyncHooks | null = null

/** Registers `invalidateGames` from `src/db/games.ts` without creating a circular import. */
export function registerGamesInvalidator(fn: GamesInvalidator): void {
  gamesInvalidator = fn
}

/** Registers `analysisRunner` hooks from `src/engine/runner.ts` without creating a circular import. */
export function registerRunnerSyncHooks(hooks: RunnerSyncHooks): void {
  runnerHooks = hooks
}

/** Single `BroadcastChannel('chess-coach')` instance shared across this browser tab. */
export const crossTab = createCrossTabBus({
  name: DEFAULT_CHANNEL_NAME,
  // Avoid opening a real BroadcastChannel in non-browser (Vitest node) environments.
  ...(typeof window === 'undefined' ? { createChannel: () => null } : {}),
})

/** Broadcasts a cache-invalidation message to other open tabs of this app. */
export function broadcast(message: CrossTabMessage): void {
  crossTab.broadcast(message)
}

async function handleRemoteMessage(message: CrossTabMessage): Promise<void> {
  switch (message.type) {
    case 'games-changed':
      gamesInvalidator?.(message.username)
      clearPageCaches()
      runnerHooks?.notifyExternalChange({ immediate: true })
      trainingResolver.notifyExternalChange()
      return

    case 'analysis-saved':
      try {
        const record = await db.analyses.get(message.gameId)
        if (record && record.username === message.username) {
          analysisStore.put(record)
        } else {
          analysisStore.invalidate(message.username)
        }
      } catch {
        analysisStore.invalidate(message.username)
      }
      clearPageCaches()
      runnerHooks?.notifyExternalChange({ immediate: false })
      return

    case 'analysis-finished':
      runnerHooks?.flushExternalChanges()
      trainingResolver.notifyExternalChange()
      return

    case 'progress-changed':
      clearPageCaches()
      runnerHooks?.notifyExternalChange({ immediate: true })
      trainingResolver.notifyExternalChange()
      return

    case 'all-changed':
      derived.clear()
      gamesInvalidator?.()
      analysisStore.invalidate()
      clearPageCaches()
      runnerHooks?.notifyExternalChange({ immediate: true })
      trainingResolver.notifyExternalChange()
      return
  }
}

let remoteQueue: Promise<void> = Promise.resolve()

crossTab.subscribe((message) => {
  remoteQueue = remoteQueue
    .then(() => handleRemoteMessage(message))
    .catch((error: unknown) => {
      console.warn('Failed to handle cross-tab message:', error)
    })
})
