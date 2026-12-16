import { describe, expect, it, vi } from 'vitest'
import {
  createCrossTabBus,
  generateTabId,
  parseCrossTabEnvelope,
  type BroadcastChannelLike,
  type CrossTabMessage,
} from './crossTab'

type MessageHandler = (event: { data: unknown }) => void

interface FakeChannel extends BroadcastChannelLike {
  readonly name: string
  readonly sent: unknown[]
  readonly closed: boolean
  emit(data: unknown): void
}

/** In-memory BroadcastChannel network for testing multiple tabs without browser APIs. */
function createFakeNetwork() {
  const channels = new Map<string, Set<FakeChannel>>()

  function createChannel(name: string): FakeChannel {
    const handlers = new Set<MessageHandler>()
    const sent: unknown[] = []
    let isClosed = false

    const channel: FakeChannel = {
      name,
      sent,
      get closed() {
        return isClosed
      },
      postMessage(message) {
        if (isClosed) throw new Error('Channel is closed')
        sent.push(message)
        const peers = channels.get(name)
        if (!peers) return
        for (const peer of [...peers]) {
          if (peer === channel || peer.closed) continue
          peer.emit(structuredClone(message))
        }
      },
      addEventListener(_type, listener) {
        handlers.add(listener)
      },
      removeEventListener(_type, listener) {
        handlers.delete(listener)
      },
      emit(data) {
        if (isClosed) return
        for (const handler of [...handlers]) {
          handler({ data })
        }
      },
      close() {
        isClosed = true
        handlers.clear()
        channels.get(name)?.delete(channel)
      },
    }

    let set = channels.get(name)
    if (!set) {
      set = new Set()
      channels.set(name, set)
    }
    set.add(channel)
    return channel
  }

  return { createChannel }
}

describe('parseCrossTabEnvelope', () => {
  it('accepts every valid message type and strips unexpected fields', () => {
    expect(
      parseCrossTabEnvelope({
        type: 'games-changed',
        username: 'alice',
        tabId: 't1',
        extra: 'ignored',
      }),
    ).toEqual({ type: 'games-changed', username: 'alice', tabId: 't1' })

    expect(
      parseCrossTabEnvelope({
        type: 'analysis-saved',
        username: 'alice',
        gameId: 'g-1',
        tabId: 't1',
      }),
    ).toEqual({ type: 'analysis-saved', username: 'alice', gameId: 'g-1', tabId: 't1' })

    expect(
      parseCrossTabEnvelope({
        type: 'analysis-finished',
        username: 'alice',
        tabId: 't1',
      }),
    ).toEqual({ type: 'analysis-finished', username: 'alice', tabId: 't1' })

    expect(parseCrossTabEnvelope({ type: 'progress-changed', tabId: 't1' })).toEqual({
      type: 'progress-changed',
      tabId: 't1',
    })

    expect(
      parseCrossTabEnvelope({ type: 'progress-changed', username: 'alice', tabId: 't1' }),
    ).toEqual({ type: 'progress-changed', username: 'alice', tabId: 't1' })

    expect(parseCrossTabEnvelope({ type: 'all-changed', tabId: 't1' })).toEqual({
      type: 'all-changed',
      tabId: 't1',
    })
  })

  it('rejects malformed, unknown or incomplete messages', () => {
    expect(parseCrossTabEnvelope(null)).toBeNull()
    expect(parseCrossTabEnvelope(undefined)).toBeNull()
    expect(parseCrossTabEnvelope('all-changed')).toBeNull()
    expect(parseCrossTabEnvelope(42)).toBeNull()
    expect(parseCrossTabEnvelope([])).toBeNull()

    // Missing or invalid tabId
    expect(parseCrossTabEnvelope({ type: 'all-changed' })).toBeNull()
    expect(parseCrossTabEnvelope({ type: 'all-changed', tabId: '' })).toBeNull()
    expect(parseCrossTabEnvelope({ type: 'all-changed', tabId: 123 })).toBeNull()

    // Unknown type
    expect(parseCrossTabEnvelope({ type: 'unknown', tabId: 't1' })).toBeNull()
    expect(parseCrossTabEnvelope({ tabId: 't1' })).toBeNull()

    // Missing or invalid payload fields
    expect(parseCrossTabEnvelope({ type: 'games-changed', tabId: 't1' })).toBeNull()
    expect(parseCrossTabEnvelope({ type: 'games-changed', username: '', tabId: 't1' })).toBeNull()
    expect(parseCrossTabEnvelope({ type: 'games-changed', username: 5, tabId: 't1' })).toBeNull()

    expect(
      parseCrossTabEnvelope({ type: 'analysis-saved', username: 'alice', tabId: 't1' }),
    ).toBeNull()
    expect(parseCrossTabEnvelope({ type: 'analysis-saved', gameId: 'g1', tabId: 't1' })).toBeNull()
    expect(
      parseCrossTabEnvelope({
        type: 'analysis-saved',
        username: 'alice',
        gameId: '',
        tabId: 't1',
      }),
    ).toBeNull()

    expect(parseCrossTabEnvelope({ type: 'analysis-finished', tabId: 't1' })).toBeNull()
    expect(
      parseCrossTabEnvelope({ type: 'analysis-finished', username: '', tabId: 't1' }),
    ).toBeNull()

    expect(
      parseCrossTabEnvelope({ type: 'progress-changed', username: '', tabId: 't1' }),
    ).toBeNull()
    expect(
      parseCrossTabEnvelope({ type: 'progress-changed', username: null, tabId: 't1' }),
    ).toBeNull()
    expect(
      parseCrossTabEnvelope({ type: 'progress-changed', username: 99, tabId: 't1' }),
    ).toBeNull()
  })
})

describe('generateTabId', () => {
  it('produces non-empty distinct ids', () => {
    const a = generateTabId()
    const b = generateTabId()
    expect(a.length).toBeGreaterThan(0)
    expect(b.length).toBeGreaterThan(0)
    expect(a).not.toBe(b)
  })
})

describe('createCrossTabBus', () => {
  it('delivers messages between tabs on the same channel and attaches tabId', () => {
    const net = createFakeNetwork()
    let chA!: FakeChannel
    const busA = createCrossTabBus({
      tabId: 'tab-a',
      createChannel: (name) => {
        chA = net.createChannel(name)
        return chA
      },
    })
    const busB = createCrossTabBus({
      tabId: 'tab-b',
      createChannel: net.createChannel,
    })

    const receivedA: CrossTabMessage[] = []
    const receivedB: CrossTabMessage[] = []
    busA.subscribe((m) => receivedA.push(m))
    busB.subscribe((m) => receivedB.push(m))

    busA.broadcast({ type: 'games-changed', username: 'alice' })
    busA.broadcast({ type: 'analysis-saved', username: 'alice', gameId: 'g1' })
    busA.broadcast({ type: 'progress-changed' })
    busA.broadcast({ type: 'all-changed' })

    expect(chA.sent[0]).toEqual({ type: 'games-changed', username: 'alice', tabId: 'tab-a' })
    expect(receivedA).toEqual([])
    expect(receivedB).toEqual([
      { type: 'games-changed', username: 'alice' },
      { type: 'analysis-saved', username: 'alice', gameId: 'g1' },
      { type: 'progress-changed' },
      { type: 'all-changed' },
    ])

    busA.close()
    busB.close()
  })

  it('ignores messages echoed back with the same tabId and malformed messages', () => {
    const net = createFakeNetwork()
    let channel!: FakeChannel
    const bus = createCrossTabBus({
      tabId: 'self-tab',
      createChannel: (name) => {
        channel = net.createChannel(name)
        return channel
      },
    })

    const received: CrossTabMessage[] = []
    bus.subscribe((m) => received.push(m))

    // Self-message must be ignored even if the transport echoes it back.
    channel.emit({ type: 'all-changed', tabId: 'self-tab' })
    // Corrupted / unknown messages must be ignored silently.
    channel.emit(null)
    channel.emit({ type: 'not-a-real-event', tabId: 'other-tab' })
    channel.emit({ type: 'games-changed', username: '', tabId: 'other-tab' })
    // Valid message from another tab is delivered.
    channel.emit({ type: 'games-changed', username: 'bob', tabId: 'other-tab' })

    expect(received).toEqual([{ type: 'games-changed', username: 'bob' }])
    bus.close()
  })

  it('prevents re-broadcast loops while handling an incoming remote message', () => {
    const net = createFakeNetwork()
    const busA = createCrossTabBus({ tabId: 'tab-a', createChannel: net.createChannel })
    const busB = createCrossTabBus({ tabId: 'tab-b', createChannel: net.createChannel })

    const receivedA: CrossTabMessage[] = []
    const receivedB: CrossTabMessage[] = []
    let handlingDuringCallback = false

    busA.subscribe((m) => receivedA.push(m))
    busB.subscribe((m) => {
      handlingDuringCallback = busB.isHandlingRemote()
      receivedB.push(m)
      // Attempting to re-broadcast while handling a remote message must be suppressed.
      busB.broadcast({ type: 'all-changed' })
    })

    expect(busB.isHandlingRemote()).toBe(false)
    busA.broadcast({ type: 'progress-changed', username: 'alice' })

    expect(handlingDuringCallback).toBe(true)
    expect(busB.isHandlingRemote()).toBe(false)
    expect(receivedB).toEqual([{ type: 'progress-changed', username: 'alice' }])
    expect(receivedA).toEqual([])

    // Normal broadcasts from busB work again after remote handling finishes.
    busB.broadcast({ type: 'all-changed' })
    expect(receivedA).toEqual([{ type: 'all-changed' }])

    busA.close()
    busB.close()
  })

  it('isolates listener errors and supports unsubscribe and close', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const net = createFakeNetwork()
    let chB!: FakeChannel
    const busA = createCrossTabBus({ tabId: 'tab-a', createChannel: net.createChannel })
    const busB = createCrossTabBus({
      tabId: 'tab-b',
      createChannel: (name) => {
        chB = net.createChannel(name)
        return chB
      },
    })

    const good = vi.fn<(m: CrossTabMessage) => void>()
    const unsubBad = busB.subscribe(() => {
      throw new Error('boom')
    })
    const unsubGood = busB.subscribe(good)

    busA.broadcast({ type: 'all-changed' })
    expect(good).toHaveBeenCalledTimes(1)
    expect(busB.isHandlingRemote()).toBe(false)
    expect(warn).toHaveBeenCalledTimes(1)

    unsubBad()
    unsubGood()
    busA.broadcast({ type: 'all-changed' })
    expect(good).toHaveBeenCalledTimes(1)

    busB.close()
    expect(chB.closed).toBe(true)
    // Broadcasting on a closed bus is a safe no-op.
    expect(() => busB.broadcast({ type: 'all-changed' })).not.toThrow()

    busA.close()
    warn.mockRestore()
  })

  it('silently no-ops when BroadcastChannel is missing or throws', () => {
    const noChannelBus = createCrossTabBus({ tabId: 't1', createChannel: () => null })
    const listener = vi.fn<(m: CrossTabMessage) => void>()
    const unsub = noChannelBus.subscribe(listener)
    expect(() => noChannelBus.broadcast({ type: 'all-changed' })).not.toThrow()
    expect(listener).not.toHaveBeenCalled()
    unsub()
    expect(() => noChannelBus.close()).not.toThrow()

    const throwingFactoryBus = createCrossTabBus({
      tabId: 't2',
      createChannel: () => {
        throw new Error('BroadcastChannel blocked')
      },
    })
    expect(() => throwingFactoryBus.broadcast({ type: 'all-changed' })).not.toThrow()
    expect(() => throwingFactoryBus.close()).not.toThrow()

    const throwingPostChannel: BroadcastChannelLike = {
      postMessage() {
        throw new Error('postMessage failed')
      },
      addEventListener() {
        // no-op
      },
      removeEventListener() {
        // no-op
      },
      close() {
        // no-op
      },
    }
    const throwingPostBus = createCrossTabBus({
      tabId: 't3',
      createChannel: () => throwingPostChannel,
    })
    expect(() => throwingPostBus.broadcast({ type: 'all-changed' })).not.toThrow()
    throwingPostBus.close()
  })

  it('silently degrades when global BroadcastChannel is unavailable', () => {
    const original = globalThis.BroadcastChannel
    // Simulate an older browser where BroadcastChannel is undefined.
    Object.defineProperty(globalThis, 'BroadcastChannel', {
      value: undefined,
      configurable: true,
      writable: true,
    })
    try {
      const bus = createCrossTabBus({ tabId: 'legacy-tab' })
      expect(() => bus.broadcast({ type: 'all-changed' })).not.toThrow()
      expect(() => bus.close()).not.toThrow()
    } finally {
      Object.defineProperty(globalThis, 'BroadcastChannel', {
        value: original,
        configurable: true,
        writable: true,
      })
    }
  })
})
