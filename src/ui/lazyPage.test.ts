import { describe, expect, it, vi } from 'vitest'
import { lazyPage } from './lazyPage'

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
