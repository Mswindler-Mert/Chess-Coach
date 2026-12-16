export const DEFAULT_CHANNEL_NAME = 'chess-coach'

export type CrossTabMessage =
  | { type: 'games-changed'; username: string }
  | { type: 'analysis-saved'; username: string; gameId: string }
  | { type: 'analysis-finished'; username: string }
  | { type: 'progress-changed'; username?: string }
  | { type: 'all-changed' }

export type CrossTabEnvelope = CrossTabMessage & { tabId: string }

/** Minimal subset of the browser BroadcastChannel API so channels can be injected in tests. */
export interface BroadcastChannelLike {
  postMessage(message: unknown): void
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void
  removeEventListener(type: 'message', listener: (event: { data: unknown }) => void): void
  close(): void
}

export interface CrossTabOptions {
  /** Channel name (defaults to `'chess-coach'`). */
  name?: string
  /** Identifier for this tab (defaults to a random id). */
  tabId?: string
  /** Factory for the underlying channel (injectable for tests; returning null disables sync). */
  createChannel?: (name: string) => BroadcastChannelLike | null
}

export interface CrossTabBus {
  readonly tabId: string
  /** Sends a message to other tabs. No-op when BroadcastChannel is unavailable, closed, or handling a remote message. */
  broadcast(message: CrossTabMessage): void
  /** Subscribes to validated messages from other tabs (own tabId is ignored). Returns unsubscribe. */
  subscribe(listener: (message: CrossTabMessage) => void): () => void
  /** True while synchronously dispatching an incoming remote message. */
  isHandlingRemote(): boolean
  /** Detaches listeners and closes the underlying channel. */
  close(): void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

/** Generates a random identifier for one browser tab. */
export function generateTabId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Validates an untrusted BroadcastChannel payload. Returns a clean `CrossTabEnvelope`
 * (stripping unknown fields) or `null` if the message is malformed or unknown.
 */
export function parseCrossTabEnvelope(raw: unknown): CrossTabEnvelope | null {
  if (!isRecord(raw)) return null
  if (!isNonEmptyString(raw.tabId)) return null
  const tabId = raw.tabId

  switch (raw.type) {
    case 'games-changed':
      if (!isNonEmptyString(raw.username)) return null
      return { type: 'games-changed', username: raw.username, tabId }

    case 'analysis-saved':
      if (!isNonEmptyString(raw.username) || !isNonEmptyString(raw.gameId)) return null
      return { type: 'analysis-saved', username: raw.username, gameId: raw.gameId, tabId }

    case 'analysis-finished':
      if (!isNonEmptyString(raw.username)) return null
      return { type: 'analysis-finished', username: raw.username, tabId }

    case 'progress-changed':
      if (raw.username === undefined) {
        return { type: 'progress-changed', tabId }
      }
      if (!isNonEmptyString(raw.username)) return null
      return { type: 'progress-changed', username: raw.username, tabId }

    case 'all-changed':
      return { type: 'all-changed', tabId }

    default:
      return null
  }
}

function stripTabId(envelope: CrossTabEnvelope): CrossTabMessage {
  switch (envelope.type) {
    case 'games-changed':
      return { type: 'games-changed', username: envelope.username }
    case 'analysis-saved':
      return { type: 'analysis-saved', username: envelope.username, gameId: envelope.gameId }
    case 'analysis-finished':
      return { type: 'analysis-finished', username: envelope.username }
    case 'progress-changed':
      return envelope.username !== undefined
        ? { type: 'progress-changed', username: envelope.username }
        : { type: 'progress-changed' }
    case 'all-changed':
      return { type: 'all-changed' }
  }
}

function defaultCreateChannel(name: string): BroadcastChannelLike | null {
  if (typeof globalThis.BroadcastChannel !== 'function') return null
  try {
    return new globalThis.BroadcastChannel(name)
  } catch {
    return null
  }
}

function openChannel(
  name: string,
  factory: (name: string) => BroadcastChannelLike | null,
): BroadcastChannelLike | null {
  try {
    return factory(name)
  } catch {
    return null
  }
}

/**
 * Pure cross-tab message bus backed by an injectable `BroadcastChannelLike`.
 * Silently degrades to a no-op when `BroadcastChannel` is unavailable.
 */
export function createCrossTabBus(options?: CrossTabOptions): CrossTabBus {
  const name = options?.name ?? DEFAULT_CHANNEL_NAME
  const tabId = options?.tabId ?? generateTabId()
  const channel = openChannel(name, options?.createChannel ?? defaultCreateChannel)
  const listeners = new Set<(message: CrossTabMessage) => void>()
  let closed = false
  let handlingDepth = 0

  const onMessage = (event: { data: unknown }): void => {
    if (closed) return
    const envelope = parseCrossTabEnvelope(event.data)
    if (!envelope || envelope.tabId === tabId) return
    const message = stripTabId(envelope)
    handlingDepth++
    try {
      for (const listener of [...listeners]) {
        try {
          listener(message)
        } catch (error) {
          console.warn('Cross-tab listener failed:', error)
        }
      }
    } finally {
      handlingDepth--
    }
  }

  if (channel) {
    channel.addEventListener('message', onMessage)
  }

  return {
    tabId,

    broadcast(message) {
      if (closed || !channel || handlingDepth > 0) return
      const envelope: CrossTabEnvelope = { ...message, tabId }
      try {
        channel.postMessage(envelope)
      } catch {
        // Ignore postMessage failures (e.g. channel closed or restricted environment).
      }
    },

    subscribe(listener) {
      if (closed) return () => undefined
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    isHandlingRemote() {
      return handlingDepth > 0
    },

    close() {
      if (closed) return
      closed = true
      listeners.clear()
      if (channel) {
        channel.removeEventListener('message', onMessage)
        try {
          channel.close()
        } catch {
          // Ignore close errors.
        }
      }
    },
  }
}
