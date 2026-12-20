import { afterEach, describe, expect, it, vi } from 'vitest'
import { lazyPage } from './lazyPage'
import { IDLE_PRELOAD_SETTLE_MS, preloadAllPagesIdle, type Preloadable } from './lazyPages'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('lazyPage', () => {
  it('shares a single import promise across repeated preload calls', async () => {
    const Dummy = () => null
    const loader = vi.fn<() => Promise<typeof Dummy>>(async () => Dummy)
    const Page = lazyPage(loader)

    const [first, second] = await Promise.all([Page.preload(), Page.preload()])
    expect(first).toBe(Dummy)
    expect(second).toBe(Dummy)
    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('swallows preload errors and clears the failed promise so later loads can retry', async () => {
    const Dummy = () => null
    const loader = vi
      .fn<() => Promise<typeof Dummy>>()
      .mockRejectedValueOnce(new Error('ChunkLoadError'))
      .mockResolvedValueOnce(Dummy)
    const Page = lazyPage(loader)

    await expect(Page.preload()).resolves.toBeNull()
    await expect(Page.preload()).resolves.toBe(Dummy)
    expect(loader).toHaveBeenCalledTimes(2)
  })
})

describe('preloadAllPagesIdle', () => {
  it('waits for the initial settling delay before sequentially preloading pages', async () => {
    vi.useFakeTimers()
    const requestIdleCallback = vi.fn<(cb: () => void) => number>((cb) =>
      Number(setTimeout(cb, 10)),
    )
    const cancelIdleCallback = vi.fn<(id: number) => void>((id) => clearTimeout(id))
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      requestIdleCallback,
      cancelIdleCallback,
    })

    const order: string[] = []
    const pageA: Preloadable = {
      preload: vi.fn<() => Promise<void>>(async () => {
        order.push('a')
      }),
    }
    const pageB: Preloadable = {
      preload: vi.fn<() => Promise<void>>(async () => {
        order.push('b')
      }),
    }

    const cleanup = preloadAllPagesIdle([pageA, pageB])

    // Nothing scheduled during cold-start settle window.
    await vi.advanceTimersByTimeAsync(IDLE_PRELOAD_SETTLE_MS - 1)
    expect(requestIdleCallback).not.toHaveBeenCalled()
    expect(order).toEqual([])

    // Settle window completes -> first idle callback runs -> second follows sequentially.
    await vi.advanceTimersByTimeAsync(15)
    expect(order).toEqual(['a'])
    await vi.advanceTimersByTimeAsync(15)
    expect(order).toEqual(['a', 'b'])

    cleanup()
  })

  it('cancels the initial settling timer cleanly on cleanup', async () => {
    vi.useFakeTimers()
    const requestIdleCallback = vi.fn<(cb: () => void) => number>((cb) =>
      Number(setTimeout(cb, 10)),
    )
    const cancelIdleCallback = vi.fn<(id: number) => void>((id) => clearTimeout(id))
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      requestIdleCallback,
      cancelIdleCallback,
    })

    const page: Preloadable = { preload: vi.fn<() => Promise<void>>(async () => undefined) }
    const cleanup = preloadAllPagesIdle([page])

    await vi.advanceTimersByTimeAsync(200)
    cleanup()

    await vi.advanceTimersByTimeAsync(IDLE_PRELOAD_SETTLE_MS + 5000)
    expect(requestIdleCallback).not.toHaveBeenCalled()
    expect(page.preload).not.toHaveBeenCalled()
  })
})
